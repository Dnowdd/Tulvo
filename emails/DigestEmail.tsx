import { Link, Section, Text } from "react-email";
import { CallToAction, EmailLayout, Paragraph, brand } from "./EmailLayout";

export interface DigestEmailProps {
  locale: "pt-BR" | "en-US";
  baseUrl: string;
  preview: string;
  eyebrow: string;
  title: string;
  greeting: string;
  cta: string;
  footnote: string;
  unsubscribeLabel: string;
  unsubscribeUrl: string;
  preferencesLabel: string;
  groups: {
    label: string;
    unsubscribeLabel: string;
    unsubscribeUrl: string;
    items: { title: string; sub: string; href: string }[];
  }[];
}

export default function DigestEmail({
  locale = "pt-BR",
  baseUrl = "http://localhost:3000",
  preview = "Your reminders for today.",
  eyebrow = "Daily digest",
  title = "2 reminders for today",
  greeting = "Hi, Ana. Here is what needs your attention.",
  cta = "Open Tulvo",
  footnote = "You get this email because daily reminders are on.",
  unsubscribeLabel = "Unsubscribe",
  unsubscribeUrl = "http://localhost:3000/api/lembretes/cancelar?token=x",
  preferencesLabel = "Change preferences",
  groups = [
    {
      label: "Bills and invoices",
      unsubscribeLabel: "Stop emails about bills and invoices",
      unsubscribeUrl: "http://localhost:3000/api/lembretes/cancelar?token=y",
      items: [{ title: "Rent is due tomorrow", sub: "R$ 1.800,00 to pay", href: "/contas-a-pagar" }],
    },
  ],
}: Partial<DigestEmailProps>) {
  return (
    <EmailLayout
      locale={locale}
      preview={preview}
      baseUrl={baseUrl}
      eyebrow={eyebrow}
      title={title}
      footnote={
        <>
          {footnote}{" "}
          <Link href={`${baseUrl}/conta`} style={{ color: brand.faint, textDecoration: "underline" }}>
            {preferencesLabel}
          </Link>
          {" · "}
          <Link href={unsubscribeUrl} style={{ color: brand.faint, textDecoration: "underline" }}>
            {unsubscribeLabel}
          </Link>
        </>
      }
    >
      <Paragraph>{greeting}</Paragraph>
      {groups.map((group) => (
        <Section key={group.label} style={{ padding: "6px 0 10px" }}>
          <Text
            style={{
              margin: "0 0 8px",
              fontSize: 11.5,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: brand.faint,
            }}
          >
            {group.label}
          </Text>
          {group.items.map((item) => (
            <Section
              key={item.href + item.title}
              style={{
                backgroundColor: brand.bg,
                border: `1px solid ${brand.border}`,
                borderRadius: 12,
                padding: "12px 14px",
                marginBottom: 8,
              }}
            >
              <Link
                href={`${baseUrl}${item.href}`}
                style={{ fontSize: 14.5, fontWeight: 700, color: brand.text, textDecoration: "none" }}
              >
                {item.title}
              </Link>
              <Text style={{ margin: "3px 0 0", fontSize: 13, lineHeight: "19px", color: brand.muted }}>
                {item.sub}
              </Text>
            </Section>
          ))}
          <Link href={group.unsubscribeUrl} style={{ fontSize: 12, color: brand.faint, textDecoration: "underline" }}>
            {group.unsubscribeLabel}
          </Link>
        </Section>
      ))}
      <CallToAction href={baseUrl}>{cta}</CallToAction>
    </EmailLayout>
  );
}
