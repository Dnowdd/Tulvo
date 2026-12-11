import { CallToAction, EmailLayout, Paragraph } from "./EmailLayout";

export default function PasswordChangedEmail({
  name = "Ana",
  baseUrl = "http://localhost:3000",
}: {
  name?: string;
  baseUrl?: string;
}) {
  const firstName = name.trim().split(/\s+/)[0];
  return (
    <EmailLayout
      preview="A senha da sua conta no Minhas Finanças foi alterada."
      baseUrl={baseUrl}
      eyebrow="Aviso de segurança"
      title="Sua senha foi alterada"
      footnote="Você recebe este aviso sempre que a senha da sua conta muda."
    >
      <Paragraph>
        Oi, {firstName}. A senha da sua conta acabou de ser redefinida e as sessões abertas em outros aparelhos foram
        encerradas.
      </Paragraph>
      <Paragraph>
        Se foi você, está tudo certo. Se não foi, redefina a senha agora mesmo para proteger seus dados.
      </Paragraph>
      <CallToAction href={`${baseUrl}/login?modo=recuperar`}>Redefinir senha</CallToAction>
    </EmailLayout>
  );
}
