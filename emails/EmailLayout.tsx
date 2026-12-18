import type { ReactNode } from "react";
import { Body, Button, Container, Head, Heading, Hr, Html, Img, Link, Preview, Section, Text } from "react-email";

export const brand = {
  accent: "#3371c1",
  accentSoft: "#e8f1fc",
  accentSoftText: "#1d5caa",
  bg: "#f3f5f9",
  surface: "#ffffff",
  text: "#232935",
  muted: "#626876",
  faint: "#8b909c",
  border: "#e3e6ec",
};

const font = "'Hanken Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const footerCopy = {
  "pt-BR": { tagline: "Tulvo · seu patrimônio num lugar só", privacy: "Privacidade" },
  "en-US": { tagline: "Tulvo · your wealth in one place", privacy: "Privacy" },
};

export function EmailLayout({
  locale = "pt-BR",
  preview,
  baseUrl,
  eyebrow,
  title,
  children,
  footnote,
}: {
  locale?: "pt-BR" | "en-US";
  preview: string;
  baseUrl: string;
  eyebrow: string;
  title: string;
  children: ReactNode;
  footnote: ReactNode;
}) {
  return (
    <Html lang={locale}>
      <Head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ margin: 0, backgroundColor: brand.bg, fontFamily: font, padding: "40px 12px" }}>
        <Container style={{ maxWidth: 520, margin: "0 auto" }}>
          <Section style={{ paddingBottom: 22 }}>
            <table role="presentation" cellPadding={0} cellSpacing={0}>
              <tbody>
                <tr>
                  <td style={{ verticalAlign: "middle" }}>
                    <Img src={`${baseUrl}/email/logo.png`} width={34} height={34} alt="" style={{ borderRadius: 9 }} />
                  </td>
                  <td style={{ verticalAlign: "middle", paddingLeft: 11 }}>
                    <Img src={`${baseUrl}/email/wordmark.png`} width={71} height={24} alt="Tulvo" />
                  </td>
                </tr>
              </tbody>
            </table>
          </Section>

          <Section
            style={{
              backgroundColor: brand.surface,
              border: `1px solid ${brand.border}`,
              borderRadius: 18,
              overflow: "hidden",
            }}
          >
            <Section style={{ height: 5, backgroundColor: brand.accent, lineHeight: "5px", fontSize: 0 }}>
              &nbsp;
            </Section>
            <Section style={{ padding: "34px 36px 36px" }}>
              <Text
                style={{
                  display: "inline-block",
                  margin: "0 0 14px",
                  padding: "4px 10px",
                  borderRadius: 999,
                  backgroundColor: brand.accentSoft,
                  color: brand.accentSoftText,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                {eyebrow}
              </Text>
              <Heading
                as="h1"
                style={{
                  margin: "0 0 12px",
                  fontSize: 26,
                  lineHeight: "32px",
                  fontWeight: 800,
                  letterSpacing: "-0.03em",
                  color: brand.text,
                }}
              >
                {title}
              </Heading>
              {children}
            </Section>
          </Section>

          <Section style={{ padding: "22px 8px 0" }}>
            <Text style={{ margin: "0 0 6px", fontSize: 12.5, lineHeight: "19px", color: brand.faint }}>
              {footnote}
            </Text>
            <Hr style={{ borderColor: brand.border, margin: "16px 0" }} />
            <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: brand.faint }}>
              {footerCopy[locale].tagline} ·{" "}
              <Link href={`${baseUrl}/privacidade`} style={{ color: brand.faint, textDecoration: "underline" }}>
                {footerCopy[locale].privacy}
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function Paragraph({ children }: { children: ReactNode }) {
  return <Text style={{ margin: "0 0 14px", fontSize: 15, lineHeight: "24px", color: brand.muted }}>{children}</Text>;
}

export function CallToAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ padding: "10px 0 22px" }}>
      <Button
        href={href}
        style={{
          display: "inline-block",
          backgroundColor: brand.accent,
          color: "#ffffff",
          fontSize: 15,
          fontWeight: 700,
          padding: "14px 26px",
          borderRadius: 12,
          textDecoration: "none",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

export function FallbackLink({ href }: { href: string }) {
  return (
    <Section
      style={{
        backgroundColor: brand.bg,
        border: `1px solid ${brand.border}`,
        borderRadius: 12,
        padding: "12px 14px",
      }}
    >
      <Text style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 700, color: brand.muted }}>
        O botão não funcionou? Copie e cole este link no navegador:
      </Text>
      <Link
        href={href}
        style={{ fontSize: 12, lineHeight: "18px", color: brand.accentSoftText, wordBreak: "break-all" }}
      >
        {href}
      </Link>
    </Section>
  );
}
