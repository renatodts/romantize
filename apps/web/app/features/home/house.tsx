const facts = [
  { title: "100% vegetal", detail: "Cera de coco e soja" },
  { title: "Artesanal", detail: "Feita à mão com cuidado" },
  { title: "Essências premium", detail: "Aromas naturais" },
  { title: "Longa duração", detail: "30–40 h de queima" },
];

export function House() {
  return (
    <section className="house" aria-labelledby="intencao-titulo">
      <div className="wrap house-grid">
        <div className="house-lead">
          <h2 id="intencao-titulo">Feita com intenção</h2>
          <p>
            Feitas à mão com cera 100% vegetal e essências premium, nossas velas trazem aconchego,
            intenção e beleza para os pequenos momentos da sua rotina.
          </p>
          <p className="where">Enviamos para todo o Brasil.</p>
        </div>
        <ul className="facts">
          {facts.map(({ title, detail }) => (
            <li key={title}>
              <strong>{title}</strong> <span>{detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
