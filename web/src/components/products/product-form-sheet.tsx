"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { ImagePlus, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { decimalField, parseDecimal } from "@/components/products/product-format";
import { BarcodeViewButton } from "@/components/products/product-barcode";
import { RequiredMark } from "@/components/ui/required-mark";
import {
  useCreateProductCategory,
  useCreateProductSubCategory,
  useMarginMode,
  useProductCategoriesQuery,
  useProductImagesQuery,
  useSaveProduct,
} from "@/hooks/use-products";
import { MAX_UPLOAD_BYTES, useUploadMedia } from "@/hooks/use-media";
import { api, ApiError } from "@/lib/api";
import { marginPercentFrom, sellingPriceFrom } from "@/lib/pricing";
import type { ProductImage, ProductRecord } from "@/lib/types";
import { ex } from "@/lib/placeholders";
import { useSaveWarehouse, useWarehousesQuery } from "@/hooks/use-warehouses";

const NO_WAREHOUSE = "__none__";

const formSchema = z.object({
  code: z.string().trim().max(60, "60 caractères maximum."),
  title: z.string().trim().min(1, "Le titre est obligatoire.").max(200, "200 caractères maximum."),
  description: z.string().trim().max(4000, "4000 caractères maximum."),
  unit: z.string().trim().max(20, "20 caractères maximum."),
  categoryId: z.string(),
  subCategoryId: z.string(),
  barcode: z.string().trim().max(64, "64 caractères maximum."),
  minimumQuantity: z.string(),
  maximumQuantity: z.string(),
  tracksInventory: z.boolean(),
  isManufactured: z.boolean(),
  isParent: z.boolean(),
  quantityOnHand: z.string(),
  purchasePrice: z.string(),
  marginPercent: z.string(),
  sellingPrice: z.string(),
  installationMinutes: z.string(),
  note: z.string().trim().max(4000, "4000 caractères maximum."),
  isPublic: z.boolean(),
  warehouseId: z.string(),
  binLocation: z.string().trim().max(100, "100 caractères maximum."),
  pickup: z.boolean(),
  delivery: z.boolean(),
  shipping: z.boolean(),
});

type FormValues = z.infer<typeof formSchema>;

function emptyValues(): FormValues {
  return {
    code: "",
    title: "",
    description: "",
    unit: "",
    categoryId: "",
    subCategoryId: "",
    barcode: "",
    minimumQuantity: "",
    maximumQuantity: "",
    // Most of what a contractor stocks is counted, so the box starts ticked.
    tracksInventory: true,
    isManufactured: false,
    isParent: false,
    warehouseId: "",
    binLocation: "",
    quantityOnHand: "",
    purchasePrice: "",
    marginPercent: "",
    sellingPrice: "",
    installationMinutes: "",
    note: "",
    isPublic: false,
    pickup: true,
    delivery: true,
    shipping: true,
  };
}

/**
 * The whole product on one panel.
 *
 * Prix d'achat, Marge and Prix de vente answer each other as they are typed, the way they do on
 * a quote pad: two of them settle the third. The one being typed is never overwritten, so a
 * price rounded to something sellable stays as typed and the margin becomes whatever it is.
 */
export function ProductFormSheet({
  open,
  onOpenChange,
  product,
  parentProductId,
  parentTitle,
  template,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: ProductRecord;
  /** Set when the panel is opened from a product's Variantes section. */
  parentProductId?: string;
  parentTitle?: string;
  /** A new variant starts from its parent's fields: only what differs is typed. */
  template?: ProductRecord;
}) {
  const isEditing = Boolean(product);
  const save = useSaveProduct();
  const marginMode = useMarginMode();
  const { data: categories, isLoading: categoriesLoading } = useProductCategoriesQuery();
  const createCategory = useCreateProductCategory();
  const createSubCategory = useCreateProductSubCategory();

  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [addingSubCategory, setAddingSubCategory] = useState(false);
  const [newSubCategory, setNewSubCategory] = useState("");
  const [addingWarehouse, setAddingWarehouse] = useState(false);
  const [newWarehouse, setNewWarehouse] = useState("");
  const createWarehouse = useSaveWarehouse();
  // The main picture, chosen here and sent once the product is saved.
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const upload = useUploadMedia();
  const queryClient = useQueryClient();
  const { data: currentImages } = useProductImagesQuery(product?.id, open);
  const currentPrimary = currentImages?.find((image) => image.isPrimary) ?? currentImages?.[0];

  function pickImage(file: File | null) {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    if (file && file.size > MAX_UPLOAD_BYTES) {
      toast.error(`${file.name} dépasse la taille permise.`);
      file = null;
    }
    setImageFile(file);
    setImagePreview(file ? URL.createObjectURL(file) : null);
  }

  /** Puts the picked picture first on the saved product, keeping any it already had. */
  async function attachImage(productId: string, file: File) {
    const asset = await upload.mutateAsync(file);
    const existing = await api.get<ProductImage[]>(`products/${productId}/images`);
    await api.post<ProductImage[]>(`products/${productId}/images`, {
      images: [
        { mediaAssetId: asset.id, name: null, isPrimary: true },
        ...existing.map((image) => ({ mediaAssetId: image.mediaAssetId, name: image.name, isPrimary: false })),
      ],
    });
    await queryClient.invalidateQueries({ queryKey: ["product", productId] });
    await queryClient.invalidateQueries({ queryKey: ["products"] });
  }

  async function onAddWarehouse() {
    const name = newWarehouse.trim();
    if (!name) return;
    try {
      const created = await createWarehouse.mutateAsync({
        values: { name, code: null, companyLocationId: null, notes: null, isDefault: false, isActive: true },
      });
      form.setValue("warehouseId", created.id, { shouldDirty: true });
      setNewWarehouse("");
      setAddingWarehouse(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de créer cet entrepôt.");
    }
  }

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: emptyValues(),
  });

  useEffect(() => {
    if (!open) return;

    const source = product ?? template;
    form.reset(
      source
        ? {
            code: source.code ?? "",
            title: source.title,
            description: source.description ?? "",
            unit: source.unit ?? "",
            categoryId: source.categoryId ?? "",
            subCategoryId: source.subCategoryId ?? "",
            barcode: source.barcode ?? "",
            minimumQuantity: decimalField(source.minimumQuantity),
            maximumQuantity: decimalField(source.maximumQuantity),
            tracksInventory: source.tracksInventory,
            isManufactured: source.isManufactured,
            isParent: source.isParent,
            warehouseId: source.warehouseId ?? "",
            binLocation: source.binLocation ?? "",
            quantityOnHand: decimalField(source.quantityOnHand),
            purchasePrice: decimalField(source.purchasePrice),
            marginPercent: decimalField(source.marginPercent),
            sellingPrice: decimalField(source.sellingPrice),
            installationMinutes: source.installationMinutes == null ? "" : String(source.installationMinutes),
            note: source.note ?? "",
            isPublic: source.isPublic,
            pickup: source.allowsPickup !== false,
            delivery: source.allowsLocalDelivery !== false,
            shipping: source.allowsShipping !== false,
          }
        : emptyValues(),
    );
    // A variant copies its parent, but not what makes it a different thing on the shelf.
    if (!product && template) {
      form.setValue("code", "");
      form.setValue("barcode", "");
      form.setValue("quantityOnHand", "");
      form.setValue("isParent", false);
    }
  }, [open, product, template, form]);

  // useWatch, not form.watch: the React Compiler lint rejects the latter inside render.
  const categoryId = useWatch({ control: form.control, name: "categoryId" });
  const tracksInventory = useWatch({ control: form.control, name: "tracksInventory" });
  const { data: warehouseList } = useWarehousesQuery();
  const warehouses = (warehouseList ?? []).filter((item) => item.isActive || item.id === product?.warehouseId);
  // A new product starts in the default warehouse; « Aucun entrepôt » stays a choice.
  const defaultWarehouseId = warehouseList?.find((item) => item.isDefault && item.isActive)?.id;
  useEffect(() => {
    if (!open || product || !defaultWarehouseId || form.getFieldState("warehouseId").isDirty) return;
    form.setValue("warehouseId", defaultWarehouseId);
  }, [open, product, defaultWarehouseId, form]);
  const isParent = useWatch({ control: form.control, name: "isParent" });

  // The second dropdown lists the chosen category's own sub-categories. Listing every
  // sub-category the company has ever made would offer "Cuivre" under Électricité.
  const subCategories = categories?.find((category) => category.id === categoryId)?.subCategories ?? [];

  /** Vendant from the two fields above it, whenever both are readable. */
  function repriceSelling(purchaseRaw: string, marginRaw: string) {
    const purchase = parseDecimal(purchaseRaw);
    const margin = parseDecimal(marginRaw, { places: 3 });
    if (purchase === "invalid" || margin === "invalid" || purchase == null || margin == null) return;

    const selling = sellingPriceFrom(purchase, margin, marginMode);
    if (selling != null) form.setValue("sellingPrice", decimalField(selling));
  }

  /** And the other way: a price typed by hand says what the margin really is. */
  function repriceMargin(sellingRaw: string) {
    const purchase = parseDecimal(form.getValues("purchasePrice"));
    const selling = parseDecimal(sellingRaw);
    if (purchase === "invalid" || selling === "invalid" || purchase == null || selling == null) return;

    const margin = marginPercentFrom(purchase, selling, marginMode);
    if (margin != null) form.setValue("marginPercent", decimalField(margin));
  }

  async function onAddCategory() {
    const name = newCategory.trim();
    if (!name) return;

    try {
      const created = await createCategory.mutateAsync(name);
      form.setValue("categoryId", created.id, { shouldValidate: true });
      form.setValue("subCategoryId", "");
      setNewCategory("");
      setAddingCategory(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de créer cette catégorie.");
    }
  }

  async function onAddSubCategory() {
    const name = newSubCategory.trim();
    if (!name || !categoryId) return;

    try {
      const created = await createSubCategory.mutateAsync({ categoryId, name });
      form.setValue("subCategoryId", created.id, { shouldValidate: true });
      setNewSubCategory("");
      setAddingSubCategory(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de créer cette sous-catégorie.");
    }
  }

  async function onSubmit(values: FormValues) {
    const purchasePrice = parseDecimal(values.purchasePrice);
    const sellingPrice = parseDecimal(values.sellingPrice);
    const marginPercent = parseDecimal(values.marginPercent, { places: 3 });
    const minimumQuantity = parseDecimal(values.minimumQuantity, { places: 3 });
    const maximumQuantity = parseDecimal(values.maximumQuantity, { places: 3 });
    const quantityOnHand = parseDecimal(values.quantityOnHand, { places: 3 });
    const installationMinutes = parseDecimal(values.installationMinutes, { places: 0 });

    if (purchasePrice === "invalid" || sellingPrice === "invalid" || marginPercent === "invalid") {
      toast.error("Un montant doit s'écrire comme 1250 ou 1250,99.");
      return;
    }

    if (minimumQuantity === "invalid" || maximumQuantity === "invalid" || quantityOnHand === "invalid") {
      toast.error("Une quantité doit s'écrire comme 12 ou 12,5.");
      return;
    }

    if (installationMinutes === "invalid") {
      toast.error("Le temps d'installation s'écrit en minutes entières.");
      return;
    }

    try {
      const saved = await save.mutateAsync({
        id: product?.id,
        values: {
          code: values.code || null,
          title: values.title,
          description: values.description || null,
          unit: values.unit || null,
          categoryId: values.categoryId || null,
          subCategoryId: values.categoryId ? values.subCategoryId || null : null,
          barcode: values.barcode || null,
          // Dropped rather than sent for a product nobody counts: a figure left in a disabled
          // field would otherwise become an opening stock movement for sand sold by the truckload.
          minimumQuantity: values.tracksInventory ? minimumQuantity : null,
          maximumQuantity: values.tracksInventory ? maximumQuantity : null,
          tracksInventory: values.tracksInventory,
          isManufactured: values.isManufactured,
          isParent: isVariant ? false : values.isParent,
          quantityOnHand: values.tracksInventory ? (quantityOnHand ?? 0) : 0,
          purchasePrice,
          marginPercent,
          sellingPrice,
          installationMinutes,
          note: values.note || null,
          warehouseId: values.warehouseId || null,
          binLocation: values.binLocation || null,
          parentProductId: product?.parentProductId ?? parentProductId ?? null,
          isPublic: values.isPublic,
          // Ticked follows the company's page; unticked takes the way away for this product.
          allowsPickup: values.pickup ? null : false,
          allowsLocalDelivery: values.delivery ? null : false,
          allowsShipping: values.shipping ? null : false,
        },
      });

      if (imageFile) {
        try {
          await attachImage(saved.id, imageFile);
        } catch (error) {
          toast.error(
            error instanceof Error ? `Produit enregistré, mais l'image n'a pas suivi : ${error.message}` : "L'image n'a pas pu être ajoutée.",
          );
        }
      }
      toast.success(isEditing ? "Produit mis à jour." : "Produit ajouté.");
      close(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer ce produit.");
    }
  }

  const isVariant = Boolean(product?.parentProductId ?? parentProductId);
  const parentName = product?.parentTitle ?? parentTitle;

  // Cleared as the panel closes rather than as it opens: the same reset, but in an event
  // handler, where it cannot cascade a render.
  function close(next: boolean) {
    if (!next) {
      setAddingCategory(false);
      setNewCategory("");
      setAddingSubCategory(false);
      setNewSubCategory("");
      setAddingWarehouse(false);
      setNewWarehouse("");
      pickImage(null);
    }
    onOpenChange(next);
  }

  return (
    <Sheet
      open={open}
      // Cleared as the panel closes rather than as it opens: the same reset, but in an event
      // handler, where it cannot cascade a render.
      onOpenChange={close}
    >
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {isEditing
              ? isVariant
                ? "Modifier la variante"
                : "Modifier le produit"
              : isVariant
                ? "Nouvelle variante"
                : "Nouveau produit"}
          </SheetTitle>
          <SheetDescription>
            {isVariant && parentName
              ? `Une déclinaison de « ${parentName} » : son propre code, sa propre quantité, son propre prix.`
              : "Ce que vous gardez en stock, installez ou revendez."}
          </SheetDescription>
        </SheetHeader>

        <form
          id="product-form"
          className="flex-1 overflow-y-auto px-4"
          // Stops here rather than bubbling: this panel is opened from pages that may themselves
          // sit inside a form, and React routes a submit up its own tree regardless of where the
          // portal puts the markup.
          onSubmit={(event) => {
            event.stopPropagation();
            return form.handleSubmit(onSubmit)(event);
          }}
          noValidate
        >
          <FieldGroup>
            <Controller
              name="title"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="product-title">
                    Titre <RequiredMark />
                  </FieldLabel>
                  <Input
                    {...field}
                    id="product-title"
                    placeholder={ex("Coude cuivre 1/2 po")}
                    aria-invalid={fieldState.invalid}
                    aria-required="true"
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="code"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="product-code">Code</FieldLabel>
                    <Input {...field} id="product-code" placeholder={ex("CU-COUDE-12")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid ? (
                      <FieldError errors={[fieldState.error]} />
                    ) : (
                      <FieldDescription>Votre référence, pas la nôtre.</FieldDescription>
                    )}
                  </Field>
                )}
              />

              <Controller
                name="barcode"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="product-barcode">Code à barres</FieldLabel>
                    <div className="flex gap-2">
                      <Input {...field} id="product-barcode" aria-invalid={fieldState.invalid} />
                      <BarcodeViewButton value={field.value} />
                    </div>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <Controller
              name="description"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="product-description">Description</FieldLabel>
                  <Textarea {...field} id="product-description" rows={3} aria-invalid={fieldState.invalid} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Field>
              <FieldLabel htmlFor="product-image">Image principale</FieldLabel>
              <div className="flex items-center gap-3">
                <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40">
                  {imagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local preview, not a served image
                    <img src={imagePreview} alt="" className="size-full object-contain" />
                  ) : currentPrimary?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
                    <img src={currentPrimary.url} alt="" className="size-full object-contain" />
                  ) : (
                    <ImagePlus className="size-5 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Input
                    id="product-image"
                    type="file"
                    accept="image/*"
                    onChange={(event) => pickImage(event.target.files?.[0] ?? null)}
                  />
                  {imageFile && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => pickImage(null)}>
                      <X />
                      Retirer
                    </Button>
                  )}
                </div>
              </div>
              <FieldDescription>
                {currentPrimary
                  ? "Une nouvelle image devient la principale ; les autres restent dans l'onglet Images."
                  : "La photo qui représente le produit. Les autres s'ajoutent dans l'onglet Images."}
              </FieldDescription>
            </Field>

            <Controller
              name="categoryId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="product-category">Catégorie</FieldLabel>
                  <div className="flex gap-2">
                    <Select
                      // null, not undefined: Base UI reads undefined as an uncontrolled select
                      // and warns when a value later makes it controlled.
                      value={field.value || null}
                      onValueChange={(value) => {
                        field.onChange(value ?? "");
                        // The sub-category belonged to the category being left behind.
                        form.setValue("subCategoryId", "");
                        setAddingSubCategory(false);
                      }}
                    >
                      <SelectTrigger id="product-category" className="w-full">
                        {/* The stored value is a GUID, so the name is looked up rather than shown
                            as itself. The empty case is handled here too: these children render
                            even when nothing is selected, so the placeholder prop never gets a turn. */}
                        <SelectValue>
                          {(id: string) =>
                            !id
                              ? categoriesLoading
                                ? "Chargement…"
                                : "Aucune catégorie"
                              : (categories?.find((category) => category.id === id)?.name ?? "Chargement…")
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(categories ?? []).map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label="Ajouter une catégorie"
                      onClick={() => setAddingCategory((current) => !current)}
                    >
                      <Plus />
                    </Button>
                  </div>

                  {addingCategory && (
                    <div className="mt-2 flex gap-2">
                      <Input
                        value={newCategory}
                        onChange={(event) => setNewCategory(event.target.value)}
                        placeholder={ex("Plomberie")}
                        aria-label="Nom de la nouvelle catégorie"
                        onKeyDown={(event) => {
                          // Enter adds the category instead of submitting the product, which
                          // would save it without the category being created for it.
                          if (event.key === "Enter") {
                            event.preventDefault();
                            onAddCategory();
                          }
                        }}
                      />
                      <Button
                        type="button"
                        onClick={onAddCategory}
                        disabled={createCategory.isPending || !newCategory.trim()}
                      >
                        {createCategory.isPending && <Spinner />}
                        Ajouter
                      </Button>
                    </div>
                  )}

                  <FieldDescription>Votre liste. Ajoutez-en une avec le bouton quand il en manque.</FieldDescription>
                </Field>
              )}
            />

            <Controller
              name="subCategoryId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="product-subcategory">Sous-catégorie</FieldLabel>
                  <div className="flex gap-2">
                    <Select
                      value={field.value || null}
                      onValueChange={(value) => field.onChange(value ?? "")}
                      disabled={!categoryId}
                    >
                      <SelectTrigger id="product-subcategory" className="w-full">
                        <SelectValue>
                          {(id: string) =>
                            !id
                              ? categoryId
                                ? "Aucune sous-catégorie"
                                : "Choisissez une catégorie"
                              : (subCategories.find((sub) => sub.id === id)?.name ?? "Chargement…")
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {subCategories.map((sub) => (
                          <SelectItem key={sub.id} value={sub.id}>
                            {sub.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label="Ajouter une sous-catégorie"
                      disabled={!categoryId}
                      onClick={() => setAddingSubCategory((current) => !current)}
                    >
                      <Plus />
                    </Button>
                  </div>

                  {addingSubCategory && categoryId && (
                    <div className="mt-2 flex gap-2">
                      <Input
                        value={newSubCategory}
                        onChange={(event) => setNewSubCategory(event.target.value)}
                        placeholder={ex("Cuivre")}
                        aria-label="Nom de la nouvelle sous-catégorie"
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            onAddSubCategory();
                          }
                        }}
                      />
                      <Button
                        type="button"
                        onClick={onAddSubCategory}
                        disabled={createSubCategory.isPending || !newSubCategory.trim()}
                      >
                        {createSubCategory.isPending && <Spinner />}
                        Ajouter
                      </Button>
                    </div>
                  )}

                  <FieldDescription>Celles de la catégorie choisie.</FieldDescription>
                </Field>
              )}
            />

            <Controller
              name="tracksInventory"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <div className="flex items-center gap-3">
                    <Checkbox
                      id="product-tracks"
                      checked={field.value}
                      disabled={isParent}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <FieldLabel htmlFor="product-tracks" className="font-normal">
                      Suivre l&apos;inventaire
                    </FieldLabel>
                  </div>
                  <FieldDescription>
                    Décochez-le pour ce qui se vend au mètre ou au voyage : les quantités ne veulent
                    alors rien dire et les écrans le disent plutôt que d&apos;afficher un zéro.
                  </FieldDescription>
                </Field>
              )}
            />

            {!isVariant && (
              <Controller
                name="isParent"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <div className="flex items-center gap-3">
                      <Checkbox
                        id="product-parent"
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          field.onChange(checked === true);
                          // A parent holds no stock: its variants do.
                          if (checked === true) form.setValue("tracksInventory", false);
                        }}
                      />
                      <FieldLabel htmlFor="product-parent" className="font-normal">
                        Produit parent
                      </FieldLabel>
                    </div>
                    <FieldDescription>
                      Pour un produit qui existe en plusieurs versions (longueur, couleur, format). Le
                      parent ne se vend pas : ce sont ses variantes, ajoutées dans l&apos;onglet
                      Variantes, qui se vendent et se comptent en inventaire.
                    </FieldDescription>
                  </Field>
                )}
              />
            )}

            <Controller
              name="isManufactured"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <div className="flex items-center gap-3">
                    <Checkbox
                      id="product-manufactured"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <FieldLabel htmlFor="product-manufactured" className="font-normal">
                      Fabriqué par l&apos;entreprise
                    </FieldLabel>
                  </div>
                  <FieldDescription>
                    Cochez-le pour un produit que vous fabriquez vous-même, sur votre chaîne de
                    production, plutôt que de l&apos;acheter.
                  </FieldDescription>
                </Field>
              )}
            />

            {/* Alone in a three-column grid so it lines up above Quantité, which is the figure it
                qualifies, and keeps the width of a short abbreviation. Outside the grid below it
                because it stays usable for a product nobody counts: sand sold by the truckload has
                no quantity but is still sold "au voyage". */}
            <div className="grid gap-4 sm:grid-cols-3">
              <Controller
                name="unit"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="product-unit">Unité</FieldLabel>
                    <Input
                      {...field}
                      id="product-unit"
                      placeholder={ex("un, pi, pi², m, kg, h, sac")}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <FieldDescription>
              Comment ce produit se compte et se vend. Elle suit la quantité et le prix partout
              où ils s&apos;affichent, et se retrouve sur les lignes qui prennent ce produit.
            </FieldDescription>

            <div className="grid gap-4 sm:grid-cols-3">
              <Controller
                name="quantityOnHand"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="product-quantity">Quantité</FieldLabel>
                    <Input
                      {...field}
                      id="product-quantity"
                      inputMode="decimal"
                      placeholder={ex("0")}
                      disabled={!tracksInventory}
                    />
                  </Field>
                )}
              />
              <Controller
                name="minimumQuantity"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="product-minimum">Minimum</FieldLabel>
                    <Input
                      {...field}
                      id="product-minimum"
                      inputMode="decimal"
                      placeholder={ex("0")}
                      disabled={!tracksInventory}
                    />
                  </Field>
                )}
              />
              <Controller
                name="maximumQuantity"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="product-maximum">Maximum</FieldLabel>
                    <Input
                      {...field}
                      id="product-maximum"
                      inputMode="decimal"
                      placeholder={ex("0")}
                      disabled={!tracksInventory}
                    />
                  </Field>
                )}
              />
            </div>

            <FieldDescription>
              {tracksInventory
                ? "Le minimum est le moment de recommander ; le maximum, ce qui est trop à garder."
                : "Ce produit n'est pas compté, alors ces trois cases restent vides."}
            </FieldDescription>

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="warehouseId"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="product-warehouse">Entrepôt</FieldLabel>
                    <Select
                      value={field.value || NO_WAREHOUSE}
                      onValueChange={(value: string | null) =>
                        field.onChange(!value || value === NO_WAREHOUSE ? "" : value)
                      }
                    >
                      <SelectTrigger id="product-warehouse" className="w-full">
                        <SelectValue>
                          {(value: string) =>
                            !value || value === NO_WAREHOUSE
                              ? "Aucun entrepôt"
                              : (warehouses.find((item) => item.id === value)?.name ?? product?.warehouseName ?? "Chargement…")
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_WAREHOUSE}>Aucun entrepôt</SelectItem>
                        {warehouses.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {item.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {addingWarehouse ? (
                      <div className="flex gap-2">
                        <Input
                          aria-label="Nom du nouvel entrepôt"
                          value={newWarehouse}
                          autoFocus
                          placeholder={ex("Atelier")}
                          onChange={(event) => setNewWarehouse(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void onAddWarehouse();
                            }
                            if (event.key === "Escape") setAddingWarehouse(false);
                          }}
                        />
                        <Button
                          type="button"
                          onClick={() => void onAddWarehouse()}
                          disabled={createWarehouse.isPending || !newWarehouse.trim()}
                        >
                          {createWarehouse.isPending ? <Spinner /> : <Plus />}
                          Créer
                        </Button>
                      </div>
                    ) : (
                      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setAddingWarehouse(true)}>
                        <Plus />
                        Nouvel entrepôt
                      </Button>
                    )}
                  </Field>
                )}
              />
              <Controller
                name="binLocation"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="product-bin">Emplacement</FieldLabel>
                    <Input {...field} id="product-bin" placeholder={ex("Allée 3, tablette B")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Controller
                name="purchasePrice"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="product-purchase">Prix d&apos;achat</FieldLabel>
                    <Input
                      {...field}
                      id="product-purchase"
                      inputMode="decimal"
                      placeholder={ex("0,00")}
                      onChange={(event) => {
                        field.onChange(event);
                        repriceSelling(event.target.value, form.getValues("marginPercent"));
                      }}
                    />
                  </Field>
                )}
              />
              <Controller
                name="marginPercent"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="product-margin">Marge (%)</FieldLabel>
                    <Input
                      {...field}
                      id="product-margin"
                      inputMode="decimal"
                      placeholder={ex("0")}
                      onChange={(event) => {
                        field.onChange(event);
                        repriceSelling(form.getValues("purchasePrice"), event.target.value);
                      }}
                    />
                  </Field>
                )}
              />
              <Controller
                name="sellingPrice"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="product-selling">Prix de vente</FieldLabel>
                    <Input
                      {...field}
                      id="product-selling"
                      inputMode="decimal"
                      placeholder={ex("0,00")}
                      onChange={(event) => {
                        field.onChange(event);
                        repriceMargin(event.target.value);
                      }}
                    />
                  </Field>
                )}
              />
            </div>

            <FieldDescription>
              {marginMode === "Division"
                ? "Marge sur le prix de vente : 100 $ à 35 % donne 153,85 $."
                : "Marge sur le coût : 100 $ à 35 % donne 135 $."}
            </FieldDescription>

            <Controller
              name="installationMinutes"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="product-installation">Temps d&apos;installation</FieldLabel>
                  <Input {...field} id="product-installation" inputMode="numeric" placeholder={ex("30")} />
                  <FieldDescription>En minutes. C&apos;est ce qui bâtit une estimation.</FieldDescription>
                </Field>
              )}
            />

            <Controller
              name="note"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="product-note">Note</FieldLabel>
                  <Textarea {...field} id="product-note" rows={2} aria-invalid={fieldState.invalid} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Controller
              name="isPublic"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <div className="flex items-center gap-3">
                    <Checkbox
                      id="product-public"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <FieldLabel htmlFor="product-public" className="font-normal">
                      Visible sur la page publique
                    </FieldLabel>
                  </div>
                  <FieldDescription>
                    Le titre, la description et le prix de vente, rien d&apos;autre.
                  </FieldDescription>
                </Field>
              )}
            />

            <Field>
              <FieldLabel>Quand il est commandé en ligne</FieldLabel>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {(
                  [
                    { name: "pickup", label: "Ramassage en magasin" },
                    { name: "delivery", label: "Livraison locale" },
                    { name: "shipping", label: "Expédition" },
                  ] as const
                ).map((option) => (
                  <Controller
                    key={option.name}
                    name={option.name}
                    control={form.control}
                    render={({ field }) => (
                      <label className="flex items-center gap-2 text-sm text-foreground">
                        <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
                        {option.label}
                      </label>
                    )}
                  />
                ))}
              </div>
              <FieldDescription>
                Décochez ce qui ne convient pas à ce produit. Seules les façons offertes sur votre page publique sont
                proposées au client.
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>

        <SheetFooter>
          <Button type="submit" form="product-form" disabled={(save.isPending || upload.isPending)}>
            {(save.isPending || upload.isPending) && <Spinner />}
            {isEditing ? "Enregistrer" : isVariant ? "Ajouter la variante" : "Ajouter le produit"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
