import type { Metadata } from "next";
import Link from "next/link";
import { Contact, LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Termos de uso",
};

export default function TermsPage() {
  return (
    <LegalPage title="Termos de uso" updatedAt="11 de dezembro de 2026">
      <section>
        <p>
          Ao criar uma conta ou usar o Minhas Finanças, você concorda com estes termos. Leia com atenção. Se não
          concordar, não use o serviço.
        </p>
      </section>

      <section>
        <h2>1. O serviço</h2>
        <p>
          O Minhas Finanças é uma ferramenta gratuita para registrar e acompanhar suas finanças pessoais: contas,
          cartões, investimentos, metas, cofrinhos, dívidas e assinaturas. Você mesmo cadastra os dados ou importa
          extratos em CSV. Não nos conectamos ao seu banco e não movimentamos dinheiro.
        </p>
      </section>

      <section>
        <h2>2. Não é consultoria financeira</h2>
        <p>
          Os números, relatórios, simulações e calculadoras servem como apoio e dependem dos dados que você informa.
          Eles <strong>não são recomendação de investimento</strong> nem consultoria financeira, contábil ou fiscal.
          Decisões financeiras são suas. Na dúvida, procure um profissional habilitado.
        </p>
      </section>

      <section>
        <h2>3. Sua conta</h2>
        <ul>
          <li>Você precisa ter pelo menos 18 anos, ou autorização de quem for responsável por você.</li>
          <li>Informe um e-mail válido, que seja seu. Ele é usado para confirmar a conta e recuperar a senha.</li>
          <li>Mantenha sua senha em segredo. Você responde pelo que for feito com a sua conta.</li>
          <li>Se suspeitar de acesso indevido, troque a senha e fale com a gente.</li>
        </ul>
      </section>

      <section>
        <h2>4. Uso aceitável</h2>
        <p>Você concorda em não:</p>
        <ul>
          <li>tentar acessar dados de outras pessoas ou burlar a segurança do app;</li>
          <li>sobrecarregar o serviço com acessos automatizados ou ataques;</li>
          <li>usar o app para qualquer atividade ilegal.</li>
        </ul>
        <p>Podemos suspender ou encerrar contas que violem estes termos.</p>
      </section>

      <section>
        <h2>5. Seus dados são seus</h2>
        <p>
          Tudo que você cadastra continua sendo seu. Você pode baixar uma cópia ou excluir a conta quando quiser em{" "}
          <Link href="/conta">Minha conta</Link>. Como tratamos esses dados está na{" "}
          <Link href="/privacidade">Política de privacidade</Link>.
        </p>
      </section>

      <section>
        <h2>6. Disponibilidade</h2>
        <p>
          Trabalhamos para manter o app no ar e seus dados seguros, mas o serviço é oferecido no estado em que se
          encontra, sem garantia de funcionamento ininterrupto ou livre de erros. Recomendamos baixar seus dados de vez
          em quando. Podemos mudar, suspender ou encerrar funcionalidades. Se formos encerrar o serviço, avisaremos com
          antecedência para você exportar seus dados.
        </p>
      </section>

      <section>
        <h2>7. Responsabilidade</h2>
        <p>
          Na extensão permitida pela lei, não respondemos por prejuízos decorrentes de decisões tomadas com base nas
          informações do app, de dados cadastrados de forma errada ou de indisponibilidades temporárias. Nada nestes
          termos limita direitos que o Código de Defesa do Consumidor garante a você.
        </p>
      </section>

      <section>
        <h2>8. Mudanças nos termos</h2>
        <p>
          Podemos atualizar estes termos. Se a mudança for relevante, avisaremos por e-mail ou dentro do app antes de
          ela valer. Continuar usando o serviço depois disso significa concordar com a nova versão.
        </p>
      </section>

      <section>
        <h2>9. Lei aplicável e contato</h2>
        <p>
          Estes termos seguem as leis do Brasil. Dúvidas? Escreva para <Contact />.
        </p>
      </section>
    </LegalPage>
  );
}
