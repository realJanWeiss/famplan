package rest

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"famplan/internal/auth"
	"famplan/internal/product"
)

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
