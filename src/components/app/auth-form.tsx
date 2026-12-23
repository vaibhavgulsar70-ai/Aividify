"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { MailCheck } from "lucide-react";
import { register, requestReset, signIn, updatePassword, type FormState } from "@/app/(auth)/actions";
import { Button, Field, Notice } from "@/components/ui";

const forms = {
  login: { action: signIn, title: "Welcome back", submit: "Sign in" },
  register: { action: register, title: "Create your account", submit: "Create account" },
  forgot: { action: requestReset, title: "Reset your password", submit: "Send reset link" },
  reset: { action: updatePassword, title: "Choose a new password", submit: "Save password" },
};

export function AuthForm({ kind, next, notice }: { kind: keyof typeof forms; next?: string; notice?: string }) {
  const { action, title, submit } = forms[kind];
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  const [visible, setVisible] = useState(false);
  const isNew = kind === "register" || kind === "reset";

  if (state.done) {
    return (
      <div className="glass rounded-2xl p-8 text-center">
        <MailCheck className="mx-auto size-10 text-violet" />
        <h1 className="mt-4 text-2xl font-bold">Almost there</h1>
        <p className="mt-2 text-soft">{state.done}</p>
        <Link href="/login" className="mt-6 inline-block text-[#b99bff] hover:underline">Back to sign in</Link>
      </div>
    );
  }
  return (
    <form action={run} className="glass space-y-5 rounded-2xl p-7 sm:p-8">
      <h1 className="text-3xl font-bold">{title}</h1>
      {(state.error || notice) && <Notice tone="bad">{state.error ?? notice}</Notice>}
      {next && <input type="hidden" name="next" value={next} />}
      {kind === "register" && (
        <Field label="Name" htmlFor="name"><input id="name" name="name" className="field" autoComplete="name" required maxLength={120} /></Field>
      )}
      {kind !== "reset" && (
        <Field label="Email" htmlFor="email">
          <input id="email" name="email" type="email" className="field" autoComplete="email" required defaultValue={state.email} key={state.email} />
        </Field>
      )}
      {kind !== "forgot" && (
        <Field label={kind === "reset" ? "New password" : "Password"} htmlFor="password" hint={isNew ? "At least 8 characters, with a letter and a number." : undefined}
          aside={<button type="button" className="text-[#b99bff] hover:underline" onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>}>
          <input id="password" name="password" type={visible ? "text" : "password"} className="field" autoComplete={isNew ? "new-password" : "current-password"} required minLength={isNew ? 8 : undefined} maxLength={72} />
        </Field>
      )}
      {kind === "reset" && (
        <Field label="Repeat the password" htmlFor="confirm"><input id="confirm" name="confirm" type={visible ? "text" : "password"} className="field" autoComplete="new-password" required /></Field>
      )}
      <Button type="submit" variant="primary" size="lg" busy={pending} className="w-full">{submit}</Button>
      <div className="flex flex-wrap justify-between gap-2 text-[15px] text-soft">
        {kind === "login" && <><Link href="/register" className="hover:text-ink">Create an account</Link><Link href="/forgot-password" className="hover:text-ink">Forgot password?</Link></>}
        {kind === "register" && <span>Already registered? <Link href="/login" className="text-ink hover:underline">Sign in</Link></span>}
        {kind === "forgot" && <Link href="/login" className="hover:text-ink">Back to sign in</Link>}
      </div>
    </form>
  );
}
