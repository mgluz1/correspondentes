import type { Metadata } from "next";
import { Form } from "./form";

export const metadata: Metadata = { title: "Solicitar credenciamento" };

export default function Page() {
  return (
    <main>
      <div className="narrow">
        <h1 className="title">Solicitar credenciamento</h1>
        <p>Responda em cinco passos rápidos. Você revisa tudo antes de enviar.</p>
        <Form />
      </div>
    </main>
  );
}
