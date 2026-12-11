import { CallToAction, EmailLayout, FallbackLink, Paragraph } from "./EmailLayout";

export default function VerifyEmail({
  name = "Ana",
  url = "https://example.com/api/auth/verify-email?token=preview",
  baseUrl = "http://localhost:3000",
}: {
  name?: string;
  url?: string;
  baseUrl?: string;
}) {
  const firstName = name.trim().split(/\s+/)[0];
  return (
    <EmailLayout
      preview="Confirme seu e-mail para começar a usar o Minhas Finanças."
      baseUrl={baseUrl}
      eyebrow="Confirmação de e-mail"
      title={`Falta pouco, ${firstName}!`}
      footnote="Se você não criou uma conta no Minhas Finanças, ignore este e-mail. Nenhuma conta será ativada."
    >
      <Paragraph>
        Confirme que este endereço é seu para ativar sua conta. Depois disso, você já pode cadastrar contas, cartões e
        acompanhar seu patrimônio.
      </Paragraph>
      <CallToAction href={url}>Confirmar meu e-mail</CallToAction>
      <Paragraph>O link vale por 24 horas.</Paragraph>
      <FallbackLink href={url} />
    </EmailLayout>
  );
}
