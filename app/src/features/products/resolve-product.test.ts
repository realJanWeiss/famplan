import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addProduct, getProducts } from "./server";
import { resolveProduct } from "./resolve-product";

vi.mock("./server", () => ({ addProduct: vi.fn(), getProducts: vi.fn() }));

const product = {
  id: 12,
  catalog_id: 4,
  name: "Oat milk",
  normalized_name: "oat milk",
  default_unit_code: "l",
  archived_at: null,
  created_at: "2026-10-04T00:00:00Z",
  updated_at: "2026-10-04T00:00:00Z",
};

describe("product entry on submit", () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    vi.resetAllMocks();
    queryClient = new QueryClient();
  });
  const input = () => ({
    productID: "",
    name: "  OAT   milk  ",
    unitCode: "l",
    householdID: 3,
    catalogID: 4,
    queryClient,
  });

  it("keeps an explicitly selected product without resolving an ambiguous name", async () => {
    expect(await resolveProduct({ ...input(), productID: "27" })).toBe(27);
    expect(getProducts).not.toHaveBeenCalled();
    expect(addProduct).not.toHaveBeenCalled();
  });

  it("reuses a normalized exact match in the recipe's catalog", async () => {
    vi.mocked(getProducts).mockResolvedValue({ products: [product] });
    expect(await resolveProduct(input())).toBe(12);
    expect(getProducts).toHaveBeenCalledWith({
      data: { includeArchived: true, householdId: 3, catalogId: 4 },
    });
    expect(addProduct).not.toHaveBeenCalled();
  });

  it("creates a missing product using the submitted unit and scope", async () => {
    vi.mocked(getProducts).mockResolvedValue({ products: [] });
    vi.mocked(addProduct).mockResolvedValue(product);
    expect(await resolveProduct(input())).toBe(12);
    expect(addProduct).toHaveBeenCalledWith({
      data: { name: "OAT milk", default_unit_code: "l", householdId: 3, catalogId: 4 },
    });
  });

  it("reuses a product created by another member during submission", async () => {
    vi.mocked(getProducts)
      .mockResolvedValueOnce({ products: [] })
      .mockResolvedValueOnce({ products: [product] });
    vi.mocked(addProduct).mockRejectedValue(new Error("a product with that name already exists"));
    expect(await resolveProduct(input())).toBe(12);
  });

  it("keeps creation failures visible when no matching product exists", async () => {
    vi.mocked(getProducts).mockResolvedValue({ products: [] });
    vi.mocked(addProduct).mockRejectedValue(new Error("Connect to save"));
    await expect(resolveProduct(input())).rejects.toThrow("Connect to save");
  });

  it("does not silently restore or duplicate an archived product", async () => {
    vi.mocked(getProducts).mockResolvedValue({
      products: [{ ...product, archived_at: "2026-10-01T00:00:00Z" }],
    });
    await expect(resolveProduct(input())).rejects.toThrow("Restore it in Products");
    expect(addProduct).not.toHaveBeenCalled();
  });

  it("rejects whitespace before making requests", async () => {
    await expect(resolveProduct({ ...input(), name: "  " })).rejects.toThrow(
      "Enter a product name",
    );
    expect(getProducts).not.toHaveBeenCalled();
    expect(addProduct).not.toHaveBeenCalled();
  });
});
