import { ArrowRight, Captions, Clapperboard, Coins, Film, Image as ImageIcon, Layers, Megaphone, PersonStanding, ScrollText, ShieldCheck, Smartphone, Type, Wand2 } from "lucide-react";
import Link from "next/link";
import { Hero } from "@/components/landing/hero";
import { PlanGrid } from "@/components/plans";
import { ButtonLink, Logo } from "@/components/ui";
import { getPublicData } from "@/lib/public-data";

export const revalidate = 300;

const WORKFLOWS = [
  { icon: Type, name: "Text to video", text: "Describe a scene, its people, place and camera angle, and get a shot back.", span: "lg:col-span-2" },
  { icon: ImageIcon, name: "Image to video", text: "Bring a photo or artwork to life while keeping its subject recognizable.", span: "" },
  { icon: Film, name: "Video to video", text: "Restyle your own footage and keep its motion and framing.", span: "" },
  { icon: PersonStanding, name: "Character animation", text: "Make a cartoon, anime, 3D or realistic character move and act.", span: "" },
  { icon: ScrollText, name: "Story to video", text: "Paste a script. It becomes scenes you can edit one by one, with the same characters throughout.", span: "lg:col-span-2" },
  { icon: Megaphone, name: "Advertisements", text: "Turn a product brief into a showcase, a brand film or a social ad.", span: "" },
  { icon: Clapperboard, name: "Cinematic shots", text: "Drone, close-up, wide, slow motion and dramatic light, one tap each.", span: "" },
  { icon: Smartphone, name: "Social media", text: "The right frame for Shorts, Reels, TikTok and long YouTube videos.", span: "" },
];

const STEPS = [
  { title: "Describe it", text: "Write a prompt, or start from an image, a clip or a whole script. Style, light and camera are one tap." },
  { title: "Pick a model", text: "You see only the settings each model really supports, and the exact credit price before you start." },
  { title: "Watch it work", text: "Follow each generation from queue to finished file. If it fails, eligible credits return on their own." },
  { title: "Finish the cut", text: "Trim, split, add captions, music and voiceover, then export in any frame." },
];

const FEATURES = [
  { icon: Layers, title: "Many models, one studio", text: "Models from fal, Replicate and Runway share one workspace. When a model isn't connected, it says so." },
  { icon: Captions, title: "An editor that exports", text: "A real timeline with transitions, text, captions and audio. It renders on your own device." },
  { icon: ShieldCheck, title: "Private by default", text: "Your uploads and videos are stored privately. Only your account can open them." },
  { icon: Coins, title: "Fair credits", text: "You are charged once a provider accepts the job, never for a request that is turned away." },
];

const FAQ = [
  ["What do I need to start?", "An email address. The free plan comes with monthly credits and the full editor, and it doesn't ask for a card."],
  ["Which AI models can I use?", "Models from several providers, including text, image and video inputs. The studio marks each model as available or unavailable, and the list grows as new providers are connected."],
  ["When are credits deducted?", "When the provider accepts your request. If the generation then fails for a technical reason, the credits are refunded automatically."],
  ["Will my subject look the same in the video?", "Image to video asks the model to keep the subject's face, clothing and proportions. How closely it does so depends on the model you choose."],
  ["Who can see my videos?", "Only you. Files are private, and links to them expire. Nothing is published unless you download and share it."],
  ["Can I use my own footage and music?", "Yes. Upload images, video and audio to the studio and editor. You are responsible for having the rights to what you upload."],
];

const wrap = "mx-auto w-full max-w-7xl px-5 sm:px-8";

export default async function LandingPage() {
  const { plans, showcase } = await getPublicData();
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-20">
        <div className={`${wrap} flex h-20 items-center justify-between gap-4`}>
          <Link href="/" aria-label="Aividify home"><Logo className="text-xl" /></Link>
          <nav aria-label="Main" className="hidden gap-7 text-[15px] text-[#d5dbf7] md:flex">
            <a href="#workflows" className="hover:text-white">Workflows</a>
            <a href="#how" className="hover:text-white">How it works</a>
            <a href="#pricing" className="hover:text-white">Pricing</a>
            <a href="#faq" className="hover:text-white">FAQ</a>
          </nav>
          <div className="flex items-center gap-1.5">
            <ButtonLink href="/login" variant="ghost" className="text-ink">Sign in</ButtonLink>
            <ButtonLink href="/register" className="bg-void/50 backdrop-blur">Create account</ButtonLink>
          </div>
        </div>
      </header>

      <main>
        <Hero />

        <section id="workflows" className={`${wrap} py-24`}>
          <h2 className="max-w-[18ch] text-4xl leading-tight font-bold sm:text-5xl">Eight ways to make a video</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {WORKFLOWS.map(({ icon: Icon, name, text, span }) => (
              <article key={name} className={`glass group flex min-h-52 flex-col justify-between rounded-2xl p-6 transition hover:border-violet/50 ${span}`}>
                <Icon className="size-7 text-violet transition group-hover:text-[#7fb0ff]" strokeWidth={1.6} />
                <div>
                  <h3 className="text-xl font-semibold">{name}</h3>
                  <p className="mt-1.5 text-soft">{text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="how" className="border-y border-line/60 bg-navy">
          <div className={`${wrap} py-24`}>
            <h2 className="text-4xl leading-tight font-bold sm:text-5xl">From idea to finished cut</h2>
            {/* The steps sit on a timeline, like clips. */}
            <ol className="mt-12 grid gap-x-1.5 gap-y-8 md:grid-cols-4">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <div className="relative h-14 rounded-lg" style={{ background: `linear-gradient(100deg, hsl(${262 - i * 14} 88% ${64 - i * 2}%), hsl(${248 - i * 14} 88% ${60 - i * 2}%))` }}>
                    <span className="absolute inset-y-2 left-2 w-1 rounded bg-white/70" /><span className="absolute inset-y-2 right-2 w-1 rounded bg-white/70" />
                  </div>
                  <h3 className="mt-5 text-xl font-semibold">{step.title}</h3>
                  <p className="mt-1.5 pr-4 text-soft">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="examples" className={`${wrap} py-24`}>
          <h2 className="text-4xl leading-tight font-bold sm:text-5xl">Made in the studio</h2>
          {showcase.length ? (
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {showcase.map((item) => (
                <figure key={item.id} className="glass overflow-hidden rounded-2xl">
                  <video src={item.url} className="aspect-video w-full bg-void object-cover" controls muted loop playsInline preload="metadata" aria-label={item.title} />
                  <figcaption className="p-5">
                    <h3 className="font-semibold">{item.title}</h3>
                    <p className="mt-1 line-clamp-3 text-[15px] text-soft">{item.prompt}</p>
                    <p className="mt-2 text-sm text-faint">Made with {item.model_name}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <p className="mt-5 max-w-[58ch] text-lg text-soft">
              This space is reserved for real videos made with Aividify, shown with their prompt and model. None have been published yet, and we won&apos;t fill it with stand-ins.
            </p>
          )}
        </section>

        <section className={`${wrap} pb-24`}>
          <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon className="size-7 text-blue" strokeWidth={1.6} />
                <h3 className="mt-4 text-xl font-semibold">{title}</h3>
                <p className="mt-1.5 text-soft">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="border-y border-line/60 bg-[linear-gradient(var(--color-navy),#120c2e)]">
          <div className={`${wrap} py-24`}>
            <h2 className="text-4xl leading-tight font-bold sm:text-5xl">Start free, grow when you publish more</h2>
            <p className="mt-4 mb-10 max-w-[60ch] text-lg text-soft">Credits pay for generations. The price depends on the model, resolution and length, and you always see it first.</p>
            {plans ? (
              <PlanGrid plans={plans} highlight="creator" action={(plan) => (
                <ButtonLink href={plan.contact_sales ? "/help" : plan.price_cents ? "/pricing" : "/register"} variant={plan.id === "creator" ? "primary" : "secondary"} className="w-full">
                  {plan.contact_sales ? "Talk to us" : plan.price_cents ? `Choose ${plan.name}` : "Start free"}
                </ButtonLink>
              )} />
            ) : (
              <p className="text-soft">Plans appear here once the database is connected.</p>
            )}
          </div>
        </section>

        <section id="faq" className={`${wrap} grid gap-10 py-24 lg:grid-cols-[1fr_2fr]`}>
          <h2 className="text-4xl leading-tight font-bold sm:text-5xl">Questions</h2>
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map(([question, answer]) => (
              <details key={question} className="group">
                <summary className="flex list-none items-center justify-between gap-4 py-5 text-lg font-semibold">
                  {question}<span className="text-2xl font-light text-violet transition group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="max-w-[65ch] pb-6 text-soft">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={`${wrap} pb-24`}>
          <div className="accent-fill relative overflow-hidden rounded-3xl px-7 py-16 sm:px-14">
            <Wand2 className="absolute -right-8 -bottom-10 size-72 rotate-12 text-white/10" strokeWidth={0.8} aria-hidden />
            <h2 className="max-w-[16ch] text-4xl leading-tight font-bold text-white sm:text-5xl">What will you make first?</h2>
            <ButtonLink href="/register" size="lg" className="mt-8 border-transparent bg-white font-semibold text-[#2a1670] hover:bg-white/90">Create a free account <ArrowRight className="size-5" /></ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line/60">
        <div className={`${wrap} flex flex-wrap items-center justify-between gap-6 py-10`}>
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap gap-6 text-[15px] text-soft">
            <a href="#workflows" className="hover:text-ink">Workflows</a>
            <a href="#pricing" className="hover:text-ink">Pricing</a>
            <Link href="/login" className="hover:text-ink">Sign in</Link>
            <Link href="/help" className="hover:text-ink">Support</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
