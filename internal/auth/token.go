package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
)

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
