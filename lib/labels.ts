import type { Lift, Severity, View } from "./analysis/types";

export const LIFT_LABEL: Record<Lift, string> = { squat: "Squat", bench: "Bench press", deadlift: "Deadlift" };

export const VIEW_LABEL: Record<View, string> = { side: "Samping", front: "Depan" };

export type Verdict = "solid" | "ok" | "fix";

export const VERDICT_LABEL: Record<Verdict, string> = {
  solid: "Rapi",
  ok: "Bisa dirapikan",
  fix: "Perbaiki dulu",
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  good: "Bagus",
  info: "Catatan",
  warn: "Perbaiki",
  risk: "Prioritas",
};

export interface Guide {
  title: string;
  tips: string[];
}

export function cameraGuide(lift: Lift, view: View): Guide {
  if (view === "front") {
    return {
      title: "Kamera dari depan",
      tips: [
        lift === "bench"
          ? "Taruh HP di arah kaki, lurus dengan tengah bangku, setinggi bangku."
          : "Taruh HP lurus di depan kamu, 3 sampai 4 meter, setinggi pinggul.",
        "Kedua tangan, lutut dan kaki harus kelihatan dari awal sampai akhir.",
        "Sandarkan HP ke sesuatu yang diam. Jangan dipegang.",
        "Mode ini cek simetri: bar miring, pinggul bergeser, lutut masuk.",
      ],
    };
  }
  return {
    title: "Kamera dari samping",
    tips: [
      lift === "bench"
        ? "Taruh HP tegak lurus ke samping bangku, 2 sampai 3 meter, setinggi bangku."
        : "Taruh HP tegak lurus ke samping badan, 3 sampai 4 meter, setinggi pinggul.",
      "Seluruh badan dan plate di ujung bar harus masuk frame dari awal sampai akhir set.",
      "Sandarkan HP ke sesuatu yang diam. Jangan dipegang, jangan di-zoom saat merekam.",
      "Mulai rekam beberapa detik sebelum angkat, berhenti setelah bar diletakkan.",
    ],
  };
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}
