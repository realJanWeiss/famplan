package rest

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"famplan/internal/auth"
	"famplan/internal/household"
	"famplan/internal/product"
)

type pinger interface {
	PingContext(context.Context) error
}

type Dependencies struct {
	DB        pinger
	Auth      *auth.Service
	Household *household.Service
	Product   *product.Service
}

// NewHandler keeps the Step 0 constructor available for callers that only
// need the health endpoint. The application uses NewHandlerWithDependencies
// to enable the feature routes.
func NewHandler(db pinger) http.Handler {
	return NewHandlerWithDependencies(Dependencies{DB: db})
}

func NewHandlerWithDependencies(deps Dependencies) http.Handler {
	protected := auth.Require(deps.Auth, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		serveProtected(w, r, deps)
	}))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/health":
			serveHealth(w, r, deps.DB)
		case r.Method == http.MethodPost && (r.URL.Path == "/auth/login" || r.URL.Path == "/login"):
			serveLogin(w, r, deps.Auth)
		case r.URL.Path == "/me" || r.URL.Path == "/household" || r.URL.Path == "/household/members" ||
			r.URL.Path == "/units" || r.URL.Path == "/products" || strings.HasPrefix(r.URL.Path, "/products/"):
			protected.ServeHTTP(w, r)
		default:
			http.NotFound(w, r)
		}
	})
}

func serveHealth(w http.ResponseWriter, r *http.Request, db pinger) {
	if db != nil {
		if err := db.PingContext(r.Context()); err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unhealthy"})
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

type loginRequest struct {
	Username    string `json:"username"`
	Password    string `json:"password"`
	HouseholdID *int64 `json:"household_id"`
}

type userResponse struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
}

type householdResponse struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Timezone string `json:"timezone"`
	MemberID int64  `json:"member_id,omitempty"`
	Role     string `json:"role,omitempty"`
}

type meResponse struct {
	User       userResponse       `json:"user"`
	Household  householdResponse  `json:"household"`
	Membership membershipResponse `json:"membership"`
}

type membershipResponse struct {
	ID   int64  `json:"id"`
	Role string `json:"role"`
}

type loginResponse struct {
	Token       string            `json:"token"`
	AccessToken string            `json:"access_token"`
	TokenType   string            `json:"token_type"`
	User        userResponse      `json:"user"`
	Household   householdResponse `json:"household"`
}

func serveLogin(w http.ResponseWriter, r *http.Request, service *auth.Service) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "authentication unavailable"})
		return
	}
	var input loginRequest
	if err := decodeJSON(w, r, &input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	result, err := service.Login(r.Context(), auth.LoginInput{
		Username: input.Username, Password: input.Password, HouseholdID: input.HouseholdID,
	})
	if err != nil {
		switch {
		case errors.Is(err, auth.ErrInvalidCredentials):
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid credentials"})
		case errors.Is(err, auth.ErrHouseholdSelectionNeeded), errors.Is(err, auth.ErrMembershipNotFound):
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		case errors.Is(err, auth.ErrNoHousehold):
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "user has no household membership"})
		default:
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "login failed"})
		}
		return
	}
	writeJSON(w, http.StatusOK, loginResponse{
		Token: result.Token, AccessToken: result.Token, TokenType: "Bearer",
		User: userJSON(result.Identity), Household: householdJSON(result.Identity),
	})
}

func serveProtected(w http.ResponseWriter, r *http.Request, deps Dependencies) {
	identity, ok := auth.IdentityFromContext(r.Context())
	if !ok {
		auth.Unauthorized(w)
		return
	}
	switch r.URL.Path {
	case "/me":
		writeJSON(w, http.StatusOK, meResponse{
			User:       userJSON(identity),
			Household:  householdJSON(identity),
			Membership: membershipResponse{ID: identity.MemberID, Role: identity.Role},
		})
	case "/household":
		serveHousehold(w, r, deps.Household, identity)
	case "/household/members":
		serveHouseholdMembers(w, r, deps.Household, identity)
	case "/units":
		serveUnits(w, r, deps.Product)
	case "/products":
		serveProducts(w, r, deps.Product)
	default:
		if strings.HasPrefix(r.URL.Path, "/products/") {
			serveProduct(w, r, deps.Product)
			return
		}
		http.NotFound(w, r)
	}
}

func serveHousehold(w http.ResponseWriter, r *http.Request, service *household.Service, identity auth.Identity) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "household service unavailable"})
		return
	}
	result, err := service.Get(r.Context(), identity.HouseholdID)
	if err != nil {
		if errors.Is(err, household.ErrNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "household not found"})
		} else {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load household failed"})
		}
		return
	}
	writeJSON(w, http.StatusOK, householdResponse{ID: result.ID, Name: result.Name, Timezone: result.Timezone, MemberID: identity.MemberID, Role: identity.Role})
}

func serveHouseholdMembers(w http.ResponseWriter, r *http.Request, service *household.Service, identity auth.Identity) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "household service unavailable"})
		return
	}
	members, err := service.Members(r.Context(), identity.HouseholdID)
	if err != nil {
		if errors.Is(err, household.ErrNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "household not found"})
		} else {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load household members failed"})
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"members": members})
}

type unitResponse struct {
	Code           string  `json:"code"`
	Name           string  `json:"name"`
	Symbol         string  `json:"symbol"`
	Dimension      string  `json:"dimension"`
	BaseMultiplier float64 `json:"base_multiplier"`
}

type productResponse struct {
	ID              int64      `json:"id"`
	HouseholdID     int64      `json:"household_id"`
	Name            string     `json:"name"`
	NormalizedName  string     `json:"normalized_name"`
	DefaultUnitCode *string    `json:"default_unit_code"`
	ArchivedAt      *time.Time `json:"archived_at"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

type productRequest struct {
	Name            *string         `json:"name"`
	DefaultUnitCode json.RawMessage `json:"default_unit_code"`
}

func serveUnits(w http.ResponseWriter, r *http.Request, service *product.Service) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "product service unavailable"})
		return
	}
	units, err := service.Units(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load units failed"})
		return
	}
	response := make([]unitResponse, 0, len(units))
	for _, unit := range units {
		response = append(response, unitJSON(unit))
	}
	writeJSON(w, http.StatusOK, map[string]any{"units": response})
}

func serveProducts(w http.ResponseWriter, r *http.Request, service *product.Service) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "product service unavailable"})
		return
	}
	identity, ok := auth.IdentityFromContext(r.Context())
	if !ok {
		auth.Unauthorized(w)
		return
	}
	switch r.Method {
	case http.MethodGet:
		serveProductList(w, r, service, identity)
	case http.MethodPost:
		serveProductCreate(w, r, service, identity)
	default:
		methodNotAllowed(w)
	}
}

func serveProductList(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	includeArchived := false
	if raw := r.URL.Query().Get("include_archived"); raw != "" {
		parsed, err := strconv.ParseBool(raw)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "include_archived must be a boolean"})
			return
		}
		includeArchived = parsed
	}
	products, err := service.List(r.Context(), identity.HouseholdID, includeArchived)
	if err != nil {
		writeProductError(w, err, "load products failed")
		return
	}
	response := make([]productResponse, 0, len(products))
	for _, item := range products {
		response = append(response, productJSON(item))
	}
	writeJSON(w, http.StatusOK, map[string]any{"products": response})
}

func serveProductCreate(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	var input productRequest
	if err := decodeJSON(w, r, &input); err != nil || input.Name == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "name is required"})
		return
	}
	defaultUnitCode, err := requestedUnitCode(input.DefaultUnitCode, "")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "default_unit_code must be a string or null"})
		return
	}
	created, err := service.Create(r.Context(), identity.HouseholdID, product.ProductInput{
		Name: *input.Name, DefaultUnitCode: defaultUnitCode,
	})
	if err != nil {
		writeProductError(w, err, "create product failed")
		return
	}
	writeJSON(w, http.StatusCreated, productJSON(created))
}

func serveProduct(w http.ResponseWriter, r *http.Request, service *product.Service) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "product service unavailable"})
		return
	}
	identity, ok := auth.IdentityFromContext(r.Context())
	if !ok {
		auth.Unauthorized(w)
		return
	}
	productID, archive, ok := parseProductPath(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	if archive {
		serveProductArchive(w, r, service, identity.HouseholdID, productID)
		return
	}
	switch r.Method {
	case http.MethodGet:
		serveProductGet(w, r, service, identity.HouseholdID, productID)
	case http.MethodPut, http.MethodPatch:
		serveProductUpdate(w, r, service, identity.HouseholdID, productID)
	case http.MethodDelete:
		serveProductDelete(w, r, service, identity.HouseholdID, productID)
	default:
		methodNotAllowed(w)
	}
}

func parseProductPath(path string) (int64, bool, bool) {
	parts := strings.Split(strings.TrimPrefix(path, "/products/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		return 0, false, false
	}
	productID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || productID <= 0 {
		return 0, false, false
	}
	switch len(parts) {
	case 1:
		return productID, false, true
	case 2:
		return productID, parts[1] == "archive", parts[1] == "archive"
	default:
		return 0, false, false
	}
}

func serveProductArchive(w http.ResponseWriter, r *http.Request, service *product.Service, householdID, productID int64) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	archived, err := service.Archive(r.Context(), householdID, productID)
	if err != nil {
		writeProductError(w, err, "archive product failed")
		return
	}
	writeJSON(w, http.StatusOK, productJSON(archived))
}

func serveProductGet(w http.ResponseWriter, r *http.Request, service *product.Service, householdID, productID int64) {
	result, err := service.Get(r.Context(), householdID, productID)
	if err != nil {
		writeProductError(w, err, "load product failed")
		return
	}
	writeJSON(w, http.StatusOK, productJSON(result))
}

func serveProductUpdate(w http.ResponseWriter, r *http.Request, service *product.Service, householdID, productID int64) {
	current, err := service.Get(r.Context(), householdID, productID)
	if err != nil {
		writeProductError(w, err, "load product failed")
		return
	}
	var input productRequest
	if err := decodeJSON(w, r, &input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	name := current.Name
	if input.Name != nil {
		name = *input.Name
	}
	currentUnit := ""
	if current.DefaultUnitCode != nil {
		currentUnit = *current.DefaultUnitCode
	}
	defaultUnitCode, err := requestedUnitCode(input.DefaultUnitCode, currentUnit)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "default_unit_code must be a string or null"})
		return
	}
	updated, err := service.Update(r.Context(), householdID, productID, product.ProductInput{
		Name: name, DefaultUnitCode: defaultUnitCode,
	})
	if err != nil {
		writeProductError(w, err, "update product failed")
		return
	}
	writeJSON(w, http.StatusOK, productJSON(updated))
}

func serveProductDelete(w http.ResponseWriter, r *http.Request, service *product.Service, householdID, productID int64) {
	if _, err := service.Archive(r.Context(), householdID, productID); err != nil {
		writeProductError(w, err, "archive product failed")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func requestedUnitCode(raw json.RawMessage, fallback string) (string, error) {
	if len(raw) == 0 {
		return fallback, nil
	}
	if string(raw) == "null" {
		return "", nil
	}
	var code string
	if err := json.Unmarshal(raw, &code); err != nil {
		return "", err
	}
	return code, nil
}

func writeProductError(w http.ResponseWriter, err error, internalMessage string) {
	switch {
	case errors.Is(err, product.ErrInvalidName), errors.Is(err, product.ErrUnitNotFound), errors.Is(err, product.ErrInvalidHousehold):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	case errors.Is(err, product.ErrDuplicate):
		writeJSON(w, http.StatusConflict, map[string]string{"error": "a product with that name already exists"})
	case errors.Is(err, product.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "product not found"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": internalMessage})
	}
}

func unitJSON(unit product.Unit) unitResponse {
	return unitResponse{
		Code: unit.Code, Name: unit.Name, Symbol: unit.Symbol, Dimension: unit.Dimension,
		BaseMultiplier: unit.BaseMultiplier,
	}
}

func productJSON(item product.Product) productResponse {
	return productResponse{
		ID: item.ID, HouseholdID: item.HouseholdID, Name: item.Name, NormalizedName: item.NormalizedName,
		DefaultUnitCode: item.DefaultUnitCode, ArchivedAt: item.ArchivedAt,
		CreatedAt: item.CreatedAt, UpdatedAt: item.UpdatedAt,
	}
}

func userJSON(identity auth.Identity) userResponse {
	return userResponse{ID: identity.UserID, Username: identity.Username, DisplayName: identity.DisplayName}
}

func householdJSON(identity auth.Identity) householdResponse {
	return householdResponse{
		ID: identity.HouseholdID, Name: identity.HouseholdName, Timezone: identity.HouseholdTimezone,
		MemberID: identity.MemberID, Role: identity.Role,
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, destination any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if err := decoder.Decode(destination); err != nil {
		return err
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return errors.New("request body contains more than one JSON value")
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func methodNotAllowed(w http.ResponseWriter) {
	w.Header().Set("Allow", "GET, POST, PUT, PATCH, DELETE")
	writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
}
