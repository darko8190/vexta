"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BadgeCheck, ImagePlus, MessageSquare, Pencil, Trash2, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { StarInput, Stars } from "@/components/public/stars";
import { useDeleteReview, useMyReviewQuery, usePublicReviewsQuery, useSaveReview } from "@/hooks/use-reviews";
import { useAuth } from "@/lib/auth-context";
import type { PublicReview } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_PHOTOS = 5;

const dateFormat = new Intl.DateTimeFormat("fr-CA", { dateStyle: "long" });

/**
 * A phone photograph weighs several megabytes and is far larger than any review shows it.
 * Shrunk in the browser to 1600 px on its long side, as JPEG, before it is sent; a file the
 * browser cannot draw is sent as it is and the API decides.
 */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

type Sort = "recents" | "meilleurs" | "pires";

/** The stars, the comments and the customers' photographs of one product. */
export function ProductReviews({
  slug,
  productId,
  productTitle,
  returnPath,
}: {
  slug: string;
  productId: string;
  productTitle: string;
  /** Where signing in brings the visitor back to: this product. */
  returnPath: string;
}) {
  const { user, loading: authLoading } = useAuth();
  const { data, isLoading, isError } = usePublicReviewsQuery(slug, productId);
  const mine = useMyReviewQuery(slug, productId, Boolean(user));
  const [writing, setWriting] = useState(false);
  const [filter, setFilter] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>("recents");
  const [zoom, setZoom] = useState<string | null>(null);

  const count = data?.count ?? 0;
  const photos = (data?.items ?? []).flatMap((review) => review.images);

  const items = (data?.items ?? [])
    .filter((review) => filter === null || review.rating === filter)
    .sort((a, b) =>
      sort === "meilleurs"
        ? b.rating - a.rating || b.createdAt.localeCompare(a.createdAt)
        : sort === "pires"
          ? a.rating - b.rating || b.createdAt.localeCompare(a.createdAt)
          : b.createdAt.localeCompare(a.createdAt),
    );

  const own = mine.data?.review ?? null;

  function writeButton() {
    if (authLoading) return <Skeleton className="h-9 w-full" />;
    if (!user) {
      return (
        <Link
          href={`/connexion?retour=${encodeURIComponent(returnPath)}`}
          className={cn(buttonVariants({ variant: "outline" }), "w-full")}
        >
          Se connecter pour écrire un avis
        </Link>
      );
    }
    if (mine.data && !mine.data.canReview) {
      return <p className="text-sm text-muted-foreground">{mine.data.reason}</p>;
    }
    return (
      <Button type="button" variant="outline" className="w-full" disabled={mine.isLoading} onClick={() => setWriting(true)}>
        {own ? <Pencil className="size-4" /> : <MessageSquare className="size-4" />}
        {own ? "Modifier mon avis" : "Écrire un avis"}
      </Button>
    );
  }

  return (
    <section aria-labelledby="avis-titre" className="scroll-mt-20" id="avis">
      <h2 id="avis-titre" className="text-xl font-semibold text-foreground">
        Avis des clients
      </h2>

      <div className="mt-4 grid gap-8 md:grid-cols-[16rem_minmax(0,1fr)]">
        {/* The figures, and the way to add one's own. */}
        <div className="space-y-4">
          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Stars value={data?.average ?? 0} className="text-xl" />
                <span className="text-lg font-semibold tabular-nums text-foreground">
                  {count > 0 ? `${(data?.average ?? 0).toLocaleString("fr-CA", { minimumFractionDigits: 1 })} sur 5` : ""}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {count === 0 ? "Aucun avis pour l'instant." : `${count} avis`}
              </p>

              {count > 0 && (
                <ul className="space-y-1.5">
                  {[5, 4, 3, 2, 1].map((step) => {
                    const n = data?.distribution[step - 1] ?? 0;
                    const share = count ? Math.round((n / count) * 100) : 0;
                    return (
                      <li key={step}>
                        <button
                          type="button"
                          disabled={n === 0}
                          aria-pressed={filter === step}
                          onClick={() => setFilter(filter === step ? null : step)}
                          className={cn(
                            "grid w-full grid-cols-[4.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 rounded-md px-1 py-0.5 text-left text-sm",
                            "enabled:hover:bg-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            filter === step && "bg-muted",
                          )}
                        >
                          <span className="text-foreground">{step} étoile{step > 1 ? "s" : ""}</span>
                          <span className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <span className="block h-full rounded-full bg-amber-400" style={{ width: `${share}%` }} />
                          </span>
                          <span className="text-right tabular-nums text-muted-foreground">{share} %</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          <div className="border-t border-border pt-4">
            <p className="mb-2 text-sm font-medium text-foreground">Vous avez ce produit?</p>
            <p className="mb-3 text-sm text-muted-foreground">Partagez votre avis avec les autres clients.</p>
            {writeButton()}
          </div>
        </div>

        {/* What people wrote. */}
        <div className="min-w-0">
          {photos.length > 0 && (
            <div className="mb-6">
              <h3 className="mb-2 text-sm font-semibold text-foreground">Photos des clients</h3>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {photos.map((photo) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setZoom(photo.url)}
                    aria-label="Agrandir la photo"
                    className="size-24 shrink-0 overflow-hidden rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.url} alt="" className="size-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {count > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {(
                [
                  ["recents", "Plus récents"],
                  ["meilleurs", "Mieux notés"],
                  ["pires", "Moins bien notés"],
                ] as const
              ).map(([value, label]) => (
                <Button key={value} type="button" size="sm" variant={sort === value ? "default" : "outline"} onClick={() => setSort(value)}>
                  {label}
                </Button>
              ))}
              {filter !== null && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setFilter(null)}>
                  <X className="size-4" />
                  {filter} étoile{filter > 1 ? "s" : ""} seulement
                </Button>
              )}
            </div>
          )}

          {isError ? (
            <p className="text-sm text-muted-foreground">Les avis n&apos;ont pas pu être chargés.</p>
          ) : isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : count === 0 ? (
            <p className="text-sm text-muted-foreground">Soyez le premier à donner votre avis sur ce produit.</p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((review) => (
                <ReviewItem key={review.id} review={review} onZoom={setZoom} />
              ))}
            </ul>
          )}
        </div>
      </div>

      {writing && (
        <ReviewDialog
          slug={slug}
          productId={productId}
          productTitle={productTitle}
          existing={own}
          onClose={() => setWriting(false)}
        />
      )}

      <Dialog open={zoom !== null} onOpenChange={(open) => !open && setZoom(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Photo d&apos;un client</DialogTitle>
          </DialogHeader>
          {zoom && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={zoom} alt="" className="max-h-[75vh] w-full rounded-lg bg-muted/30 object-contain" />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ReviewItem({ review, onZoom }: { review: PublicReview; onZoom: (url: string) => void }) {
  return (
    <li className="py-4 first:pt-0">
      <div className="flex items-center gap-2 text-sm">
        <span className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground" aria-hidden="true">
          {review.authorName.charAt(0)}
        </span>
        <span className="font-medium text-foreground">{review.authorName}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Stars value={review.rating} />
        {review.title && <span className="font-semibold text-foreground">{review.title}</span>}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {dateFormat.format(new Date(review.createdAt))}
        {review.edited && " · modifié"}
        {review.verifiedPurchase && (
          <span className="ml-2 inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
            <BadgeCheck className="size-3.5" />
            Achat vérifié
          </span>
        )}
      </p>
      {review.body && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">{review.body}</p>}
      {review.images.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {review.images.map((image) => (
            <button
              key={image.id}
              type="button"
              onClick={() => onZoom(image.url)}
              aria-label="Agrandir la photo"
              className="size-20 overflow-hidden rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

function ReviewDialog({
  slug,
  productId,
  productTitle,
  existing,
  onClose,
}: {
  slug: string;
  productId: string;
  productTitle: string;
  existing: PublicReview | null;
  onClose: () => void;
}) {
  const save = useSaveReview(slug, productId);
  const remove = useDeleteReview(slug, productId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [kept, setKept] = useState(existing?.images ?? []);
  const [added, setAdded] = useState<{ file: File; preview: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const room = MAX_PHOTOS - kept.length - added.length;
  const busy = save.isPending || remove.isPending;

  function pick(files: FileList | null) {
    if (!files) return;
    const chosen = Array.from(files).filter((file) => file.type.startsWith("image/")).slice(0, Math.max(0, room));
    setAdded((current) => [...current, ...chosen.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function submit() {
    setError(null);
    if (rating < 1) {
      setError("Choisissez une note de une à cinq étoiles.");
      return;
    }
    try {
      const photos = await Promise.all(added.map((item) => shrink(item.file)));
      await save.mutateAsync({ rating, title, body, keepImageIds: kept.map((image) => image.id), photos });
      toast.success(existing ? "Votre avis est modifié." : "Merci! Votre avis est publié.");
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "L'avis n'a pas pu être enregistré.");
    }
  }

  async function erase() {
    setError(null);
    try {
      await remove.mutateAsync();
      toast.success("Votre avis est supprimé.");
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "L'avis n'a pas pu être supprimé.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? "Modifier mon avis" : "Écrire un avis"}</DialogTitle>
          <DialogDescription>{productTitle}</DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] overflow-y-auto px-4 pb-2">
          <FieldGroup>
            <Field>
              <FieldLabel>Note globale</FieldLabel>
              <StarInput value={rating} onChange={setRating} />
            </Field>
            <Field>
              <FieldLabel htmlFor="avis-titre-champ">Titre</FieldLabel>
              <Input
                id="avis-titre-champ"
                value={title}
                maxLength={120}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ex. : Solide et facile à installer"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="avis-texte">Commentaire</FieldLabel>
              <Textarea
                id="avis-texte"
                value={body}
                maxLength={4000}
                rows={5}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Ce que vous avez aimé ou moins aimé, l'usage que vous en faites…"
              />
            </Field>
            <Field>
              <FieldLabel>Photos</FieldLabel>
              <FieldDescription>Facultatif. Jusqu&apos;à {MAX_PHOTOS} photos.</FieldDescription>
              <div className="flex flex-wrap gap-2">
                {kept.map((image) => (
                  <Thumb key={image.id} src={image.url} onRemove={() => setKept((list) => list.filter((item) => item.id !== image.id))} />
                ))}
                {added.map((item) => (
                  <Thumb
                    key={item.preview}
                    src={item.preview}
                    onRemove={() => setAdded((list) => list.filter((other) => other.preview !== item.preview))}
                  />
                ))}
                {room > 0 && (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className="flex size-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ImagePlus className="size-5" />
                    Ajouter
                  </button>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={(event) => pick(event.target.files)}
              />
            </Field>
          </FieldGroup>

          {error && (
            <Alert variant="destructive" className="mt-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          {existing ? (
            confirmDelete ? (
              <Button type="button" variant="destructive" disabled={busy} onClick={erase}>
                {remove.isPending ? <Spinner /> : <Trash2 className="size-4" />}
                Supprimer mon avis
              </Button>
            ) : (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-4" />
                Supprimer…
              </Button>
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Annuler
            </Button>
            <Button type="button" disabled={busy} onClick={submit}>
              {save.isPending && <Spinner />}
              {existing ? "Enregistrer mon avis" : "Publier mon avis"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Thumb({ src, onRemove }: { src: string; onRemove: () => void }) {
  return (
    <div className="relative size-20 overflow-hidden rounded-md border border-border">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="size-full object-cover" />
      <button
        type="button"
        onClick={onRemove}
        aria-label="Retirer la photo"
        className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
