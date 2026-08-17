"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAccount } from "wagmi";

const PASS = {
  issuer: "Harbor & Pine Textiles Ltd",
  debtor: "Northridge Apparel Co.",
  invoiceNumber: "INV-2026-1842",
  faceValueUsd: "24960",
  issueDate: "2026-08-18",
  dueDate: "2026-09-17",
  file: "/fixtures/pass.jpg",
};

const FAIL = {
  ...PASS,
  invoiceNumber: "INV-2026-0091",
  faceValueUsd: "14400",
  file: "/fixtures/fail.jpg",
};

export default function OriginatePage() {
  const router = useRouter();
  const { isConnected } = useAccount();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState(PASS);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function loadFixture(which: typeof PASS) {
    setForm(which);
    const res = await fetch(which.file);
    const blob = await res.blob();
    const name = which.file.split("/").pop() || "invoice.jpg";
    setFile(new File([blob], name, { type: blob.type || "image/jpeg" }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!file) {
      setErr("Attach the invoice PDF or image.");
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.append("file", file);
      Object.entries(form).forEach(([k, v]) => {
        if (k !== "file") data.append(k, v);
      });
      const res = await fetch("/api/verify", { method: "POST", body: data });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Verification failed");
      router.push(`/verify/${json.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Verification failed");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <p className="chip">Step 1 · Originate</p>
      <h1 className="mt-4 font-serif text-4xl md:text-5xl">Submit a receivable</h1>
      <p className="mt-3 max-w-2xl text-paper/65">
        Upload the commercial invoice. Grok reads the document, matches it to the claim, and
        either authorizes a mint or blocks it with a plain-English reason.
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="btn-ghost text-xs" onClick={() => loadFixture(PASS)}>
          Load PASS fixture
        </button>
        <button type="button" className="btn-ghost text-xs" onClick={() => loadFixture(FAIL)}>
          Load FAIL fixture
        </button>
      </div>

      <form onSubmit={onSubmit} className="mt-8 space-y-6">
        <div
          className="rounded-xl border border-dashed border-paper/20 bg-ink-800/40 p-6 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) setFile(f);
          }}
        >
          <p className="text-sm text-paper/70">PDF, PNG, or JPEG · invoice face</p>
          <label className="mt-3 inline-block cursor-pointer text-gold-200 underline-offset-4 hover:underline">
            {file ? file.name : "Choose a file"}
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/jpg"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Issuer (seller)" value={form.issuer} onChange={(v) => set("issuer", v)} />
          <Field label="Debtor (buyer of goods)" value={form.debtor} onChange={(v) => set("debtor", v)} />
          <Field label="Invoice number" value={form.invoiceNumber} onChange={(v) => set("invoiceNumber", v)} />
          <Field label="Face value (USD)" value={form.faceValueUsd} onChange={(v) => set("faceValueUsd", v)} />
          <div>
            <label>Issue date</label>
            <input type="date" value={form.issueDate} onChange={(e) => set("issueDate", e.target.value)} />
          </div>
          <div>
            <label>Due date</label>
            <input type="date" value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
          </div>
        </div>

        {err && <p className="text-sm text-wax-400">{err}</p>}

        <button className="btn-gold" disabled={busy}>
          {busy ? "Grok is reading the invoice…" : isConnected ? "Verify with Grok" : "Verify (connect wallet to mint later)"}
        </button>
      </form>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label>{label}</label>
      <input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
