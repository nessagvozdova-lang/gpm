"use client";
import type { AboutPage } from "@/lib/about-page";
import { DeliveryOptions } from "./delivery";
import { useTranslate, LocalizedForm } from "@/components/localization";

import Link from "next/link";
import { SocialLinks } from "./social-links";
import Image from "next/image";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, Mail, Clock } from "lucide-react";
import { Button } from "./ui/button";
import { Accordion, Reveal } from "./catalog";
import { Field } from "./customer";
import { api, useStore } from "./store-provider";
export function About({ content }: { content: AboutPage }) {
  const tr = useTranslate();
  const text = content.text[tr.locale];
  return (
    <>
      <div className="about-head wrap">
        {text.eyebrow && <span className="eyebrow">{text.eyebrow}</span>}
        <h1>
          {text.heading}
          {text.accent && (
            <>
              <br />
              <em>{text.accent}</em>
            </>
          )}
        </h1>
        {text.introduction && <p>{text.introduction}</p>}
      </div>
      <div className="about-hero">
        <Image
          src={content.image}
          alt={text.photoAlt}
          width={1600}
          height={900}
          priority
          sizes="(max-width: 760px) calc(100vw - 28px), calc(100vw - 56px)"
        />
      </div>
      <div className="wrap about-body">
        <Reveal>
          {text.storyEyebrow && (
            <span className="eyebrow">{text.storyEyebrow}</span>
          )}
          <h2>{text.storyHeading}</h2>
          {text.storyFirst && <p>{text.storyFirst}</p>}
          {text.storySecond && <p>{text.storySecond}</p>}
        </Reveal>
        <Reveal className="about-values">
          {text.values.map((value, i) => (
            <div key={i}>
              <span>{String(i + 1).padStart(2, "0")}</span>
              <h3>{value.title}</h3>
              <p>{value.body}</p>
            </div>
          ))}
        </Reveal>
      </div>
      <section className="story-section wrap section about-closing">
        {text.closingEyebrow && (
          <span className="eyebrow">{text.closingEyebrow}</span>
        )}
        <h2>{text.closingHeading}</h2>
        <Button asChild>
          <Link href={content.href}>
            {text.button} <ArrowRight size={17} />
          </Link>
        </Button>
        <SocialLinks />
      </section>
    </>
  );
}
export function Contact() {
  const tr = useTranslate();
  const [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="wrap page-space contact-page">
      <div className="page-title">
        <h1>{tr("A question about a product?")}</h1>
        <p>{tr("Write to us.")}</p>
      </div>
      <div className="contact-support">
        <div className="contact-support-item">
          <Mail size={20} strokeWidth={1.2} aria-hidden="true" />
          <div>
            <strong>{tr("Order & product support")}</strong>
            <p>{tr("Use the form to reach the GPM team.")}</p>
          </div>
        </div>
        <div className="contact-support-item">
          <Clock size={20} strokeWidth={1.2} aria-hidden="true" />
          <div>
            <strong>{tr("Customer care")}</strong>
            <p>{tr("Use the form to reach the GPM team.")}</p>
          </div>
        </div>
        <Link className="text-link" href="/faq">
          {tr("Your question might be here")} <ArrowUpRight size={16} />
        </Link>
      </div>
      <div className="contact-form">
        {tr(
          sent ? (
            <div className="contact-success">
              <h2>{tr("Message sent")}</h2>
              <p>
                {tr(
                  "Your message is saved with our customer care team. We’ll reply by email.",
                )}{" "}
              </p>
              <Button variant="outline" onClick={() => setSent(false)}>
                {tr("Send another message")}{" "}
              </Button>
            </div>
          ) : (
            <LocalizedForm
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                const f = Object.fromEntries(new FormData(e.currentTarget));
                try {
                  await api("contact", f);
                  setSent(true);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="form-row">
                <Field
                  label={tr("Full name")}
                  name="name"
                  minLength={2}
                  maxLength={120}
                  autoComplete="name"
                />
                <Field
                  label={tr("Email address")}
                  name="email"
                  type="email"
                  autoComplete="email"
                />
              </div>
              <Field
                label={tr("Phone number")}
                name="phone"
                type="tel"
                required
                minLength={3}
                maxLength={30}
                autoComplete="tel"
              />
              <label className="field">
                {tr("Your message")}{" "}
                <textarea
                  name="message"
                  rows={4}
                  required
                  minLength={10}
                  maxLength={5000}
                />
              </label>
              <input
                className="honeypot"
                tabIndex={-1}
                name="website"
                autoComplete="off"
                aria-hidden="true"
              />
              <p className="small muted">
                {tr("We’ll use your details to answer your request.")}
                {tr(" ")}
                <Link href="/privacy">{tr("Privacy policy")}</Link>
              </p>
              {tr(
                error && (
                  <p className="form-error" role="alert">
                    {tr(error)}
                  </p>
                ),
              )}
              <Button type="submit" disabled={busy}>
                {tr(busy ? "Sending your note…" : "Send your message")}
                <ArrowRight size={17} />
              </Button>
            </LocalizedForm>
          ),
        )}
      </div>
    </div>
  );
}
const faq: [string, string | null][] = [
  [
    "How do I find the right size?",
    "Each product page lists its dimensions and available sizes. For cabin luggage, check your airline’s current size allowance before travelling.",
  ],
  [
    "Which materials are used?",
    "Materials are listed on every product page. Our development collection includes leather, canvas and polycarbonate pieces. Follow the care information supplied with your item.",
  ],
  [
    "Where do you deliver?",
    "We deliver across Moldova. Express delivery is available only in Chișinău.",
  ],
  ["How much is delivery?", null],
  [
    "How can I pay?",
    "Payment on delivery is available when enabled by the store. Secure card payments are offered through Stripe once the payment provider is connected. No card details are stored by GPM.",
  ],
  [
    "How do I track my order?",
    "Sign in to your account and open the order. Once dispatched, its tracking reference appears alongside the order status. Guest customers can use the confirmation page in the same browser, or contact support.",
  ],
  [
    "Can I change or cancel an order?",
    "You can cancel an unprocessed order from its confirmation page. If it has already moved to processing or shipping, send our team a message.",
  ],
  [
    "How do I care for my bag?",
    "Use a soft, dry cloth and keep the piece away from prolonged sunlight and moisture. Store it in a breathable bag. Follow material-specific instructions on the product page.",
  ],
];
export function InfoPage({ type }: { type: string }) {
  const tr = useTranslate();
  const isFaq = type === "faq";
  return (
    <div className="wrap info-page">
      <span className="eyebrow">{tr("GOOD TO KNOW")}</span>
      <h1>{tr(isFaq ? "A few things, answered." : "The journey to you.")}</h1>
      <p className="info-intro">
        {tr(
          isFaq
            ? "A little clarity for your next chapter with GPM."
            : "Considered delivery, from our door to yours.",
        )}
      </p>
      {tr(
        isFaq ? (
          faq.map(([q, a]) => (
            <Accordion key={q} title={tr(q)}>
              {a ? <p>{tr(a)}</p> : <DeliveryOptions />}
            </Accordion>
          ))
        ) : (
          <>
            <Accordion title={tr("Where we deliver")}>
              <p>
                {tr(
                  "We deliver across Moldova. Express delivery is available only in Chișinău.",
                )}
              </p>
            </Accordion>
            <Accordion title={tr("Delivery options & costs")}>
              <DeliveryOptions />
            </Accordion>
            <Accordion title={tr("Following your order")}>
              <p>
                {tr(
                  "Order status and tracking information are available in your account once the team updates the shipment. For guest orders, keep your confirmation page or contact support with your order number.",
                )}{" "}
              </p>
            </Accordion>
            <p>
              <Link href="/returns-and-refunds" className="text-link">
                {tr("Returns & statutory rights")} <ArrowRight size={16} />
              </Link>
            </p>
          </>
        ),
      )}
      {isFaq && (
        <div className="info-help">
          <h2>{tr("Still a question on your mind?")}</h2>
          <Link href="/contact" className="text-link">
            {tr("Let’s talk")} <ArrowRight size={17} />
          </Link>
        </div>
      )}
    </div>
  );
}
