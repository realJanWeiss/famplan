package rest

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"famplan/internal/auth"
	"famplan/internal/product"
)

type productRequest struct {
	Name            *string         `json:"name"`
	DefaultUnitCode json.RawMessage `json:"default_unit_code"`
}

func ensureProductService(w http.ResponseWriter, service *product.Service) bool {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "product service unavailable"})
		return false
	}
	return true
}

func serveUnits(w http.ResponseWriter, r *http.Request, service *product.Service) {
	if !ensureProductService(w, service) {
		return
	}
	units, err := service.Units(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load units failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"units": units})
}

func serveProductList(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	if !ensureProductService(w, service) {
		return
	}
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
	writeJSON(w, http.StatusOK, map[string]any{"products": products})
}

func serveProductCreate(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	if !ensureProductService(w, service) {
		return
	}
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
	writeJSON(w, http.StatusCreated, created)
}

func parseProductID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	productID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || productID <= 0 {
		http.NotFound(w, r)
		return 0, false
	}
	return productID, true
}

func serveProductArchive(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	if !ensureProductService(w, service) {
		return
	}
	productID, ok := parseProductID(w, r)
	if !ok {
		return
	}
	archived, err := service.Archive(r.Context(), identity.HouseholdID, productID)
	if err != nil {
		writeProductError(w, err, "archive product failed")
		return
	}
	writeJSON(w, http.StatusOK, archived)
}

func serveProductGet(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	if !ensureProductService(w, service) {
		return
	}
	productID, ok := parseProductID(w, r)
	if !ok {
		return
	}
	result, err := service.Get(r.Context(), identity.HouseholdID, productID)
	if err != nil {
		writeProductError(w, err, "load product failed")
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func serveProductUpdate(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	if !ensureProductService(w, service) {
		return
	}
	productID, ok := parseProductID(w, r)
	if !ok {
		return
	}
	var input productRequest
	if err := decodeJSON(w, r, &input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	defaultUnitCode, err := requestedUnitCode(input.DefaultUnitCode, "")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "default_unit_code must be a string or null"})
		return
	}
	updated, err := service.UpdatePatch(r.Context(), identity.HouseholdID, productID, product.ProductPatch{
		Name: input.Name, DefaultUnitCode: defaultUnitCode, DefaultUnitCodeSet: len(input.DefaultUnitCode) > 0,
	})
	if err != nil {
		writeProductError(w, err, "update product failed")
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func serveProductDelete(w http.ResponseWriter, r *http.Request, service *product.Service, identity auth.Identity) {
	if !ensureProductService(w, service) {
		return
	}
	productID, ok := parseProductID(w, r)
	if !ok {
		return
	}
	if _, err := service.Archive(r.Context(), identity.HouseholdID, productID); err != nil {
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
