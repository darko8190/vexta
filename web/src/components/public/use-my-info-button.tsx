"use client";

import { useEffect, useRef, useState } from "react";
import { UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/lib/auth-context";

interface MyProfile {
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  country: string | null;
}

/** Which of the account's details goes in a question pointed at this target. */
function valueFor(target: string | undefined, me: MyProfile): string | null {
  switch (target) {
    case "Prenom":
      return me.firstName;
    case "Nom":
      return me.lastName;
    case "Courriel":
      return me.email;
    case "Telephone":
      return me.phone;
    case "AdresseRue":
      return me.line1;
    case "AdresseComplement":
      return me.line2;
    case "AdresseVille":
      return me.city;
    case "AdresseProvince":
      return me.province;
    case "AdresseCodePostal":
      return me.postalCode;
    case "AdressePays":
      return me.country;
    default:
      return null;
  }
}

/**
 * Fills a company's form with what the visitor's Vexta account already knows — name, courriel,
 * telephone and address — instead of having them type it again. Shown only to someone signed
 * in, on a form with questions it can answer; every answer stays editable afterwards.
 */
export function UseMyInfoButton({
  fields,
  onFill,
  auto = true,
}: {
  fields: { id: string; target?: string }[];
  onFill: (fieldId: string, value: string) => void;
  /** Fill once by itself when the form opens to someone signed in, quietly. */
  auto?: boolean;
}) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const autoFilled = useRef(false);
  const fillable = fields.filter((field) => field.target && field.target !== "Aucun");

  // Someone signed in — often just back from creating their account for this form — finds
  // their details already in place. Once per form opening; the button stays to fill again.
  useEffect(() => {
    if (!auto || autoFilled.current || !user || fillable.length === 0) return;
    autoFilled.current = true;
    void fill(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, user, fillable.length]);

  if (!user || fillable.length === 0) return null;

  async function fill(quiet = false) {
    setLoading(true);
    try {
      const response = await fetch("/api/proxy/mon-profil");
      if (!response.ok) throw new Error();
      const me = (await response.json()) as MyProfile;
      let filled = 0;
      for (const field of fillable) {
        const value = valueFor(field.target, me);
        if (value) {
          onFill(field.id, value);
          filled++;
        }
      }
      if (quiet) return;
      toast.success(
        filled > 0
          ? "Vos informations sont remplies. Vérifiez-les avant d'envoyer."
          : "Votre compte n'a pas encore ces informations : complétez-les dans Mon CV.",
      );
    } catch {
      if (!quiet) toast.error("Vos informations n'ont pas pu être lues.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button type="button" variant="outline" onClick={() => void fill()} disabled={loading} className="w-full sm:w-auto">
      {loading ? <Spinner /> : <UserCheck />}
      Utiliser les informations de mon compte Vexta
    </Button>
  );
}
