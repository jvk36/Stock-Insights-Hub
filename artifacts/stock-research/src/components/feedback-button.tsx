import { useRef, useState } from "react";
import { CheckCircle2, AlertTriangle, Loader2, MessageSquareText } from "lucide-react";
import { useSubmitFeedback } from "@workspace/api-client-react";
import type { FeedbackInput } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Category = FeedbackInput["category"];
const CATEGORIES: Category[] = ["Bug report", "Suggestion", "Other"];
const ALLOWED_KEYS = ["lab", "tab", "view", "history", "performance", "risk", "portfolio"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function capturePage(): string {
  let path = window.location.pathname || "/";
  if (!path.startsWith("/") || path.startsWith("//")) path = "/" + path.replace(/^\/+/, "");
  const src = new URLSearchParams(window.location.search);
  const out = new URLSearchParams();
  for (const key of ALLOWED_KEYS) {
    const v = src.get(key);
    if (v !== null) out.set(key, v.slice(0, 64));
  }
  const qs = out.toString();
  let page = qs ? `${path}?${qs}` : path;
  if (page.length > 512) page = path.length > 512 ? path.slice(0, 512) : path;
  return page;
}

function safeServerMessage(err: unknown): string | null {
  const data = (err as { data?: unknown } | null)?.data;
  if (data && typeof data === "object") {
    const msg = (data as { error?: unknown }).error;
    if (typeof msg === "string") {
      const t = msg.trim().replace(/[<>]/g, "");
      if (t && t.length <= 300) return t;
    }
  }
  return null;
}

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("Suggestion");
  const [message, setMessage] = useState("");
  const [replyEmail, setReplyEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorText, setErrorText] = useState("");
  const idRef = useRef<{ key: string; id: string } | null>(null);
  const mutation = useSubmitFeedback();
  const pending = mutation.isPending;

  const trimmed = message.trim();
  const email = replyEmail.trim();
  const messageError = trimmed.length < 10 ? "Write at least 10 characters." : trimmed.length > 5000 ? "Keep it under 5,000 characters." : null;
  const emailError = email && (email.length > 254 || !EMAIL_RE.test(email)) ? "Enter a valid email or leave it blank." : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (pending || messageError || emailError) return;
    const payload: Omit<FeedbackInput, "submissionId"> = {
      category,
      message: trimmed,
      page: capturePage(),
      ...(email ? { replyEmail: email } : {}),
      ...(website ? { website: website.slice(0, 200) } : {}),
    };
    const key = JSON.stringify(payload);
    if (!idRef.current || idRef.current.key !== key) idRef.current = { key, id: newId() };
    const submissionId = idRef.current.id;
    setStatus("idle");
    mutation.mutate(
      { data: { ...payload, submissionId } },
      {
        onSuccess: (r) => {
          if (r?.accepted) {
            idRef.current = null;
            setMessage("");
            setTouched(false);
            setStatus("success");
          } else {
            setErrorText("Feedback was not accepted. Your draft is intact; please try again.");
            setStatus("error");
          }
        },
        onError: (err) => {
          const s = safeServerMessage(err);
          setErrorText(`${s ? s + " " : ""}Nothing was lost. Check your connection and select Send again to retry.`);
          setStatus("error");
        },
      },
    );
  };

  const onOpenChange = (next: boolean) => {
    if (pending && !next) return;
    setOpen(next);
    if (!next && status === "success") setStatus("idle");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          data-testid="button-feedback"
          className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
          Feedback
        </button>
      </DialogTrigger>
      <DialogContent
        data-testid="dialog-feedback"
        className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto border-card-border bg-card p-0 sm:rounded-lg [&>button]:disabled:opacity-40"
        onEscapeKeyDown={(e) => pending && e.preventDefault()}
        onPointerDownOutside={(e) => pending && e.preventDefault()}
        onInteractOutside={(e) => pending && e.preventDefault()}
      >
        <div className="border-b bg-muted/50 px-5 py-4">
          <DialogHeader className="space-y-1 text-left">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Feedback / desk</p>
            <DialogTitle className="text-lg font-bold tracking-tight">Send feedback</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Report a bug or suggest an improvement. Don't include passwords, payment details, or other sensitive information.
            </DialogDescription>
          </DialogHeader>
        </div>
        <form onSubmit={submit} noValidate className="space-y-4 px-5 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="feedback-category">Category</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as Category)} disabled={pending}>
              <SelectTrigger id="feedback-category" data-testid="select-feedback-category" className="bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="feedback-message">Message</Label>
              <span className={`font-mono text-[11px] tabular-nums ${trimmed.length > 5000 ? "text-destructive" : "text-muted-foreground"}`}>{trimmed.length}/5000</span>
            </div>
            <Textarea
              id="feedback-message"
              data-testid="input-feedback-message"
              value={message}
              onChange={(e) => { setMessage(e.target.value); if (status === "success") setStatus("idle"); }}
              disabled={pending}
              rows={6}
              maxLength={5200}
              required
              aria-invalid={touched && !!messageError}
              aria-describedby={touched && messageError ? "feedback-message-error" : undefined}
              placeholder="What happened, or what would make your research easier?"
              className="resize-y bg-background"
            />
            {touched && messageError && <p id="feedback-message-error" className="text-xs text-destructive">{messageError}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="feedback-email">Reply email <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input
              id="feedback-email"
              data-testid="input-feedback-email"
              type="email"
              autoComplete="email"
              value={replyEmail}
              onChange={(e) => setReplyEmail(e.target.value)}
              disabled={pending}
              maxLength={254}
              aria-invalid={touched && !!emailError}
              aria-describedby={touched && emailError ? "feedback-email-error" : undefined}
              placeholder="you@example.com"
              className="bg-background"
            />
            {touched && emailError && <p id="feedback-email-error" className="text-xs text-destructive">{emailError}</p>}
          </div>
          <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
            <label htmlFor="feedback-website">Website</label>
            <input id="feedback-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          <div aria-live="polite" role="status">
            {status === "success" && (
              <div data-testid="feedback-success" className="flex items-start gap-2 rounded-md border border-success/30 bg-success/10 p-3 text-sm text-foreground animate-in fade-in-0 slide-in-from-bottom-1">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>Thanks. Your feedback was received.</span>
              </div>
            )}
          </div>
          <div aria-live="assertive" role="alert">
            {status === "error" && (
              <div data-testid="feedback-error" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-foreground animate-in fade-in-0">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                <span>Couldn't send feedback. {errorText}</span>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 border-t pt-4 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              {status === "success" ? "Close" : "Cancel"}
            </Button>
            <Button type="submit" data-testid="button-send-feedback" disabled={pending} className="min-w-[9rem] transition-opacity">
              {pending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Sending</> : status === "error" ? "Retry send" : "Send feedback"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
