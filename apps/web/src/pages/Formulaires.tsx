import { useState } from "react";
import { Page, PageHead, TabsBar } from "../components/ui";
import InscriptionsPanel from "./Inscriptions";
import FormsPanel from "./FormsPanel";

// Un seul onglet « Formulaires » : les inscriptions des adhérents (saison) et les formulaires à la volée (stages, animations…)
export default function Formulaires() {
  const [tab, setTab] = useState("adherents");
  return (
    <>
      <PageHead eyebrow="Inscriptions" title="Formulaires" />
      <TabsBar label="Formulaires" active={tab} onChange={setTab} tabs={[["adherents", "Inscriptions des adhérents"], ["libres", "Stages et animations"]]} />
      <Page>{tab === "adherents" ? <InscriptionsPanel /> : <FormsPanel />}</Page>
    </>
  );
}
