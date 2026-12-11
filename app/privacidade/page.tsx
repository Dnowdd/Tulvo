import type { Metadata } from "next";
import Link from "next/link";
import { Contact, LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Política de privacidade",
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Política de privacidade" updatedAt="11 de dezembro de 2026">
      <section>
        <p>
          O Minhas Finanças é um app para organizar suas finanças pessoais. Esta política explica quais dados coletamos,
          por que coletamos e quais são os seus direitos, de acordo com a Lei Geral de Proteção de Dados (Lei nº
          13.709/2018, a LGPD).
        </p>
      </section>

      <section>
        <h2>1. Quem cuida dos seus dados</h2>
        <p>
          O controlador dos dados é o responsável pelo Minhas Finanças. Para qualquer assunto sobre privacidade,
          inclusive para exercer seus direitos, fale com a gente em <Contact />.
        </p>
      </section>

      <section>
        <h2>2. Dados que coletamos</h2>
        <ul>
          <li>
            <strong>Dados da conta:</strong> nome, e-mail e senha. A senha é guardada apenas como hash e nunca em texto.
          </li>
          <li>
            <strong>Dados financeiros que você cadastra:</strong> contas, saldos, lançamentos, cartões, faturas,
            investimentos, metas, cofrinhos, dívidas, assinaturas, categorias e extratos importados.
          </li>
          <li>
            <strong>Dados técnicos de sessão:</strong> endereço IP e navegador usados para entrar. Servem para manter
            você conectado e proteger a conta contra acessos indevidos.
          </li>
        </ul>
        <p>
          Não pedimos senhas de banco, não nos conectamos às suas contas bancárias e não coletamos dados de cartão para
          pagamento.
        </p>
      </section>

      <section>
        <h2>3. Para que usamos</h2>
        <ul>
          <li>Prestar o serviço: mostrar seus saldos, relatórios, projeções e lembretes.</li>
          <li>Autenticar você, confirmar seu e-mail e permitir a recuperação de senha.</li>
          <li>Enviar e-mails essenciais da conta, como confirmação de cadastro e avisos de segurança.</li>
          <li>Prevenir fraudes e abusos, por exemplo limitando tentativas de login.</li>
        </ul>
        <p>
          A base legal é a execução do contrato com você (art. 7º, V, da LGPD) e, para segurança e prevenção a fraudes,
          o legítimo interesse (art. 7º, IX). <strong>Não vendemos seus dados</strong>, não os usamos para publicidade e
          não fazemos perfis para terceiros.
        </p>
      </section>

      <section>
        <h2>4. Com quem compartilhamos</h2>
        <p>
          Só com fornecedores necessários para o app funcionar, que tratam os dados em nosso nome e seguem nossas
          instruções:
        </p>
        <ul>
          <li>Provedores de hospedagem e de banco de dados, onde o app e seus dados ficam armazenados.</li>
          <li>Resend, serviço que envia os e-mails da conta.</li>
        </ul>
        <p>
          Alguns desses fornecedores podem armazenar dados fora do Brasil. Nesses casos, exigimos garantias adequadas de
          proteção, como prevê a LGPD. Também podemos compartilhar dados quando a lei ou uma autoridade competente
          exigir.
        </p>
      </section>

      <section>
        <h2>5. Cookies</h2>
        <p>
          Usamos apenas um cookie essencial, que mantém sua sessão ativa. Suas preferências de aparência ficam salvas no
          próprio navegador. Não usamos cookies de rastreamento nem de publicidade.
        </p>
      </section>

      <section>
        <h2>6. Por quanto tempo guardamos</h2>
        <p>
          Seus dados ficam guardados enquanto sua conta existir. Ao excluir a conta, apagamos seus dados dos sistemas
          ativos na hora. Cópias de segurança são sobrescritas no ciclo normal de backup. Só mantemos algo por mais
          tempo quando a lei exigir.
        </p>
      </section>

      <section>
        <h2>7. Seus direitos</h2>
        <p>Pela LGPD, você pode a qualquer momento:</p>
        <ul>
          <li>confirmar que tratamos seus dados e acessá-los;</li>
          <li>corrigir dados incompletos ou desatualizados;</li>
          <li>
            receber uma cópia dos seus dados (portabilidade). Use <strong>Baixar meus dados</strong> em{" "}
            <Link href="/conta">Minha conta</Link>;
          </li>
          <li>
            excluir sua conta e seus dados. Use <strong>Excluir minha conta</strong> em{" "}
            <Link href="/conta">Minha conta</Link>;
          </li>
          <li>saber com quem compartilhamos seus dados e revogar consentimentos.</li>
        </ul>
        <p>
          Para qualquer outro pedido, escreva para <Contact />. Você também pode reclamar à Autoridade Nacional de
          Proteção de Dados (ANPD).
        </p>
      </section>

      <section>
        <h2>8. Segurança</h2>
        <p>
          Usamos conexão criptografada (HTTPS), senhas com hash, limite de tentativas de login, confirmação de e-mail e
          isolamento dos dados de cada usuário. Nenhum sistema é totalmente imune a falhas. Se acontecer um incidente
          que traga risco a você, avisaremos você e a ANPD, como manda a lei.
        </p>
      </section>

      <section>
        <h2>9. Mudanças nesta política</h2>
        <p>
          Se mudarmos esta política de forma relevante, avisaremos por e-mail ou dentro do app antes de a mudança valer.
        </p>
      </section>
    </LegalPage>
  );
}
