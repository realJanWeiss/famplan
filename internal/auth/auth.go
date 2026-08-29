// Package auth contains authentication models, password handling, JWTs, and
// the service used by both HTTP transports.
package auth

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/argon2"
)

var (
	ErrInvalidCredentials       = errors.New("invalid credentials")
	ErrInvalidToken             = errors.New("invalid token")
	ErrMembershipNotFound       = errors.New("household membership not found")
	ErrNoHousehold              = errors.New("user does not belong to a household")
	ErrHouseholdSelectionNeeded = errors.New("a household must be selected")
)

// User is the public representation of an account. Password hashes are kept
// on UserRecord and never leave the auth service.
type User struct {
	ID          int64
	Username    string
	DisplayName string
	DisabledAt  *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

type UserRecord struct {
	User
	PasswordHash string
}

type Membership struct {
	ID                int64
	HouseholdID       int64
	UserID            int64
	Role              string
	HouseholdName     string
	HouseholdTimezone string
}

// Identity is the authenticated request principal. HouseholdID is always
// selected at login and is the scope used by household-owned features.
type Identity struct {
	UserID            int64
	MemberID          int64
	HouseholdID       int64
	Username          string
	DisplayName       string
	Role              string
	HouseholdName     string
	HouseholdTimezone string
}

type Repository interface {
	FindUserByUsername(context.Context, string) (UserRecord, error)
	FindUserByID(context.Context, int64) (UserRecord, error)
	ListMemberships(context.Context, int64) ([]Membership, error)
	FindMembership(context.Context, int64, int64) (Membership, error)
}

type PasswordVerifier interface {
	Verify(string, string) bool
}

type PasswordHasher interface {
	PasswordVerifier
	Hash(string) (string, error)
}

// Argon2idPasswordHasher uses the recommended memory-hard password hashing
// algorithm. The PHC string includes the parameters and random salt so hashes
// remain self-describing if the defaults change later.
type Argon2idPasswordHasher struct {
	Memory      uint32
	Iterations  uint32
	Parallelism uint8
	SaltLength  uint32
	KeyLength   uint32
}

var DefaultArgon2idPasswordHasher = Argon2idPasswordHasher{
	Memory:      64 * 1024,
	Iterations:  3,
	Parallelism: 2,
	SaltLength:  16,
	KeyLength:   32,
}

func (h Argon2idPasswordHasher) Hash(password string) (string, error) {
	if password == "" {
		return "", fmt.Errorf("password must not be empty")
	}
	if h.Memory == 0 || h.Iterations == 0 || h.Parallelism == 0 || h.SaltLength == 0 || h.KeyLength == 0 {
		return "", fmt.Errorf("invalid Argon2id parameters")
	}

	salt := make([]byte, h.SaltLength)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate password salt: %w", err)
	}
	key := argon2.IDKey([]byte(password), salt, h.Iterations, h.Memory, h.Parallelism, h.KeyLength)
	encode := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		h.Memory, h.Iterations, h.Parallelism, encode(salt), encode(key)), nil
}

func (h Argon2idPasswordHasher) Verify(password, encoded string) bool {
	if password == "" {
		return false
	}
	parts, ok := parseArgon2Hash(encoded)
	if !ok {
		return false
	}
	memory, iterations, parallelism, ok := parseArgon2Parameters(parts[3])
	if !ok {
		return false
	}
	salt, ok := decodeBase64(parts[4])
	if !ok || len(salt) == 0 {
		return false
	}
	expected, ok := decodeBase64(parts[5])
	if !ok || len(expected) == 0 {
		return false
	}
	actual := argon2.IDKey([]byte(password), salt, iterations, memory, parallelism, uint32(len(expected)))
	return subtle.ConstantTimeCompare(actual, expected) == 1
}

func parseArgon2Hash(encoded string) ([]string, bool) {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 {
		return nil, false
	}
	if parts[0] != "" || parts[1] != "argon2id" || parts[2] != "v=19" {
		return nil, false
	}
	return parts, true
}

func parseArgon2Parameters(encoded string) (uint32, uint32, uint8, bool) {
	params, ok := parseArgon2ParameterMap(encoded)
	if !ok {
		return 0, 0, 0, false
	}
	return argon2ParameterValues(params)
}

func parseArgon2ParameterMap(encoded string) (map[string]uint64, bool) {
	params := map[string]uint64{}
	for _, item := range strings.Split(encoded, ",") {
		pair := strings.SplitN(item, "=", 2)
		if len(pair) != 2 {
			return nil, false
		}
		if pair[0] == "" {
			return nil, false
		}
		value, err := strconv.ParseUint(pair[1], 10, 32)
		if err != nil {
			return nil, false
		}
		params[pair[0]] = value
	}
	return params, true
}

func argon2ParameterValues(params map[string]uint64) (uint32, uint32, uint8, bool) {
	memory, memoryOK := params["m"]
	iterations, iterationsOK := params["t"]
	parallelism, parallelismOK := params["p"]
	if !memoryOK {
		return 0, 0, 0, false
	}
	if !iterationsOK {
		return 0, 0, 0, false
	}
	if !parallelismOK {
		return 0, 0, 0, false
	}
	if memory == 0 {
		return 0, 0, 0, false
	}
	if iterations == 0 {
		return 0, 0, 0, false
	}
	if parallelism == 0 {
		return 0, 0, 0, false
	}
	if memory > 1024*1024 {
		return 0, 0, 0, false
	}
	if iterations > 100 {
		return 0, 0, 0, false
	}
	if parallelism > 32 {
		return 0, 0, 0, false
	}
	return uint32(memory), uint32(iterations), uint8(parallelism), true
}

func decodeBase64(value string) ([]byte, bool) {
	decoded, err := base64.RawStdEncoding.DecodeString(value)
	if err == nil {
		return decoded, true
	}
	decoded, err = base64.StdEncoding.DecodeString(value)
	return decoded, err == nil
}

type Claims struct {
	UserID      int64
	MemberID    int64
	HouseholdID int64
	IssuedAt    time.Time
	ExpiresAt   time.Time
}

type tokenHeader struct {
	Algorithm string `json:"alg"`
	Type      string `json:"typ"`
}

type tokenPayload struct {
	Subject     string `json:"sub"`
	UserID      int64  `json:"user_id"`
	MemberID    int64  `json:"member_id"`
	HouseholdID int64  `json:"household_id"`
	IssuedAt    int64  `json:"iat"`
	ExpiresAt   int64  `json:"exp"`
	Issuer      string `json:"iss"`
}

type TokenManager struct {
	secret []byte
	ttl    time.Duration
	issuer string
	now    func() time.Time
}

func NewTokenManager(secret string, ttl time.Duration) (*TokenManager, error) {
	return NewTokenManagerWithClock(secret, ttl, time.Now)
}

func NewTokenManagerWithClock(secret string, ttl time.Duration, now func() time.Time) (*TokenManager, error) {
	if strings.TrimSpace(secret) == "" {
		return nil, fmt.Errorf("JWT secret must not be empty")
	}
	if ttl <= 0 {
		return nil, fmt.Errorf("JWT TTL must be positive")
	}
	if now == nil {
		now = time.Now
	}
	return &TokenManager{secret: []byte(secret), ttl: ttl, issuer: "famplan", now: now}, nil
}

func (m *TokenManager) Issue(claims Claims) (string, error) {
	if m == nil || len(m.secret) == 0 {
		return "", fmt.Errorf("JWT manager is not configured")
	}
	if claims.UserID <= 0 || claims.MemberID <= 0 || claims.HouseholdID <= 0 {
		return "", fmt.Errorf("JWT claims must identify a user, member, and household")
	}
	now := m.now().UTC().Truncate(time.Second)
	payload := tokenPayload{
		Subject:     strconv.FormatInt(claims.UserID, 10),
		UserID:      claims.UserID,
		MemberID:    claims.MemberID,
		HouseholdID: claims.HouseholdID,
		IssuedAt:    now.Unix(),
		ExpiresAt:   now.Add(m.ttl).Unix(),
		Issuer:      m.issuer,
	}
	return m.sign(tokenHeader{Algorithm: "HS256", Type: "JWT"}, payload)
}

func (m *TokenManager) Parse(token string) (Claims, error) {
	if m == nil || len(m.secret) == 0 {
		return Claims{}, ErrInvalidToken
	}
	parts, ok := splitToken(token)
	if !ok {
		return Claims{}, ErrInvalidToken
	}
	if !validTokenHeader(parts[0]) || !m.validTokenSignature(parts) {
		return Claims{}, ErrInvalidToken
	}
	payload, ok := parseTokenPayload(parts[1], m.issuer)
	if !ok {
		return Claims{}, ErrInvalidToken
	}
	now := m.now().Unix()
	if payload.ExpiresAt <= now {
		return Claims{}, ErrInvalidToken
	}
	if payload.IssuedAt > now+60 {
		return Claims{}, ErrInvalidToken
	}
	return Claims{
		UserID:      payload.UserID,
		MemberID:    payload.MemberID,
		HouseholdID: payload.HouseholdID,
		IssuedAt:    time.Unix(payload.IssuedAt, 0).UTC(),
		ExpiresAt:   time.Unix(payload.ExpiresAt, 0).UTC(),
	}, nil
}

func splitToken(token string) ([]string, bool) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return nil, false
	}
	for _, part := range parts {
		if part == "" {
			return nil, false
		}
	}
	return parts, true
}

func validTokenHeader(encoded string) bool {
	headerBytes, ok := decodeTokenPart(encoded)
	if !ok {
		return false
	}
	var header tokenHeader
	if err := json.Unmarshal(headerBytes, &header); err != nil {
		return false
	}
	if header.Algorithm != "HS256" {
		return false
	}
	return header.Type == "JWT"
}

func (m *TokenManager) validTokenSignature(parts []string) bool {
	providedSignature, ok := decodeTokenPart(parts[2])
	if !ok {
		return false
	}
	mac := hmac.New(sha256.New, m.secret)
	_, _ = mac.Write([]byte(parts[0] + "." + parts[1]))
	return hmac.Equal(providedSignature, mac.Sum(nil))
}

func parseTokenPayload(encoded, issuer string) (tokenPayload, bool) {
	payloadBytes, ok := decodeTokenPart(encoded)
	if !ok {
		return tokenPayload{}, false
	}
	var payload tokenPayload
	if err := json.Unmarshal(payloadBytes, &payload); err != nil {
		return tokenPayload{}, false
	}
	if payload.Issuer != issuer || payload.UserID <= 0 || payload.MemberID <= 0 || payload.HouseholdID <= 0 {
		return tokenPayload{}, false
	}
	if payload.IssuedAt <= 0 || payload.ExpiresAt <= 0 {
		return tokenPayload{}, false
	}
	if payload.Subject != strconv.FormatInt(payload.UserID, 10) {
		return tokenPayload{}, false
	}
	return payload, true
}

func decodeTokenPart(value string) ([]byte, bool) {
	decoded, err := base64.RawURLEncoding.DecodeString(value)
	return decoded, err == nil
}

func (m *TokenManager) sign(header tokenHeader, payload tokenPayload) (string, error) {
	encode := base64.RawURLEncoding.EncodeToString
	headerBytes, err := json.Marshal(header)
	if err != nil {
		return "", err
	}
	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	part1, part2 := encode(headerBytes), encode(payloadBytes)
	mac := hmac.New(sha256.New, m.secret)
	_, _ = mac.Write([]byte(part1 + "." + part2))
	return part1 + "." + part2 + "." + encode(mac.Sum(nil)), nil
}

type LoginInput struct {
	Username    string
	Password    string
	HouseholdID *int64
}

type LoginResult struct {
	Token    string
	Identity Identity
}

type Service struct {
	repository Repository
	passwords  PasswordVerifier
	tokens     *TokenManager
}

func NewService(repository Repository, passwords PasswordVerifier, tokens *TokenManager) (*Service, error) {
	if repository == nil {
		return nil, fmt.Errorf("auth repository is required")
	}
	if passwords == nil {
		return nil, fmt.Errorf("password hasher is required")
	}
	if tokens == nil {
		return nil, fmt.Errorf("JWT manager is required")
	}
	return &Service{repository: repository, passwords: passwords, tokens: tokens}, nil
}

func (s *Service) Login(ctx context.Context, input LoginInput) (LoginResult, error) {
	username := strings.TrimSpace(input.Username)
	if username == "" || input.Password == "" {
		return LoginResult{}, ErrInvalidCredentials
	}
	user, err := s.repository.FindUserByUsername(ctx, username)
	if err != nil {
		if errors.Is(err, ErrUserNotFound) {
			return LoginResult{}, ErrInvalidCredentials
		}
		return LoginResult{}, fmt.Errorf("find user: %w", err)
	}
	if user.DisabledAt != nil || !s.passwords.Verify(input.Password, user.PasswordHash) {
		return LoginResult{}, ErrInvalidCredentials
	}
	memberships, err := s.repository.ListMemberships(ctx, user.ID)
	if err != nil {
		return LoginResult{}, fmt.Errorf("list memberships: %w", err)
	}
	if len(memberships) == 0 {
		return LoginResult{}, ErrNoHousehold
	}
	membership, err := chooseMembership(memberships, input.HouseholdID)
	if err != nil {
		return LoginResult{}, err
	}
	identity := identityFor(user.User, membership)
	token, err := s.tokens.Issue(Claims{UserID: identity.UserID, MemberID: identity.MemberID, HouseholdID: identity.HouseholdID})
	if err != nil {
		return LoginResult{}, fmt.Errorf("issue JWT: %w", err)
	}
	return LoginResult{Token: token, Identity: identity}, nil
}

func (s *Service) Authenticate(ctx context.Context, token string) (Identity, error) {
	claims, err := s.tokens.Parse(strings.TrimSpace(token))
	if err != nil {
		return Identity{}, ErrInvalidToken
	}
	user, err := s.repository.FindUserByID(ctx, claims.UserID)
	if err != nil {
		return Identity{}, ErrInvalidToken
	}
	if user.DisabledAt != nil {
		return Identity{}, ErrInvalidToken
	}
	membership, err := s.repository.FindMembership(ctx, claims.UserID, claims.HouseholdID)
	if err != nil || membership.ID != claims.MemberID {
		return Identity{}, ErrInvalidToken
	}
	return identityFor(user.User, membership), nil
}

func chooseMembership(memberships []Membership, householdID *int64) (Membership, error) {
	if householdID != nil {
		for _, membership := range memberships {
			if membership.HouseholdID == *householdID {
				return membership, nil
			}
		}
		return Membership{}, ErrMembershipNotFound
	}
	if len(memberships) != 1 {
		return Membership{}, ErrHouseholdSelectionNeeded
	}
	return memberships[0], nil
}

func identityFor(user User, membership Membership) Identity {
	return Identity{
		UserID:            user.ID,
		MemberID:          membership.ID,
		HouseholdID:       membership.HouseholdID,
		Username:          user.Username,
		DisplayName:       user.DisplayName,
		Role:              membership.Role,
		HouseholdName:     membership.HouseholdName,
		HouseholdTimezone: membership.HouseholdTimezone,
	}
}

var ErrUserNotFound = errors.New("user not found")

type contextKey struct{}

func WithIdentity(ctx context.Context, identity Identity) context.Context {
	return context.WithValue(ctx, contextKey{}, identity)
}

func IdentityFromContext(ctx context.Context) (Identity, bool) {
	identity, ok := ctx.Value(contextKey{}).(Identity)
	return identity, ok
}

func ExtractBearerToken(r *http.Request) (string, error) {
	header := strings.TrimSpace(r.Header.Get("Authorization"))
	if header == "" {
		return "", ErrInvalidToken
	}
	parts := strings.Fields(header)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || parts[1] == "" {
		return "", ErrInvalidToken
	}
	return parts[1], nil
}

func Require(service *Service, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if service == nil {
			Unauthorized(w)
			return
		}
		token, err := ExtractBearerToken(r)
		if err != nil {
			Unauthorized(w)
			return
		}
		identity, err := service.Authenticate(r.Context(), token)
		if err != nil {
			Unauthorized(w)
			return
		}
		next.ServeHTTP(w, r.WithContext(WithIdentity(r.Context(), identity)))
	})
}

func Unauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", "Bearer")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnauthorized)
	_, _ = w.Write([]byte(`{"error":"unauthorized"}` + "\n"))
}
