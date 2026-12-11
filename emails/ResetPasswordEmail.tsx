import { CallToAction, EmailLayout, FallbackLink, Paragraph } from "./EmailLayout";

export default function ResetPasswordEmail({
  name = "Ana",
  url = "https://example.com/api/auth/reset-password/preview",
  baseUrl = "http://localhost:3000",
}: {
  name?: string;
  url?: string;
  baseUrl?: string;
}) {
  const firstName = name.trim().split(/\s+/)[0];
  return (
    <EmailLayout
      preview="Use este link para criar uma nova senha no Minhas Finanças."
      baseUrl={baseUrl}
      eyebrow="Redefinição de senha"
      title="Vamos criar uma nova senha"
      footnote="Não pediu para trocar a senha? Ignore este e-mail. Sua senha atual continua valendo e ninguém consegue alterá-la sem este link."
    >
      <Paragraph>
        Oi, {firstName}. Recebemos um pedido para redefinir a senha da sua conta. Clique no botão abaixo para escolher
        uma nova.
      </Paragraph>
      <CallToAction href={url}>Criar nova senha</CallToAction>
      <Paragraph>Por segurança, o link vale por 1 hora e só pode ser usado uma vez.</Paragraph>
      <FallbackLink href={url} />
    </EmailLayout>
  );
}
