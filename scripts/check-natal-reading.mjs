import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { createServer as createNetServer } from "node:net";

const root = process.cwd();
const chromeBin = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sparkle = "M12 0l1.35 9.15L22.5 12";
const featureBase = "299bc6c";
const markPath = readFileSync("pages/institutional/assets/favicon.svg", "utf8").match(
  /<path d="([^"]+)"/,
)[1];

const shared = {
  kicker: "Para ler com a vela acesa",
  heading: "A vela",
  aromaKicker: "Aroma",
  pyramid: "Pirâmide olfativa",
  weight: "Vela aromática · 150g",
  brand: "Romantize",
  edition: "Coleção de Natal · 2026",
  skip: "Ir para o conteúdo",
};

const readings = [
  {
    slug: "belem",
    dir: "pages/natal-2026-belem",
    route: "# route: /natal-2026/belem/",
    field: "#962e23",
    ink: "#fffaf3",
    colorScheme: "dark",
    accent: "#fffaf3",
    h1: "Belém",
    epigraph: "E tu, Belém, de modo nenhum és a menor.",
    cite: "Mateus 2, 6",
    paragraphs: [
      "A estrela parou sobre uma cidade pequena.",
      "Belém tinha estalagens cheias, uma noite comum e um lugar no chão. O menino nasce onde ainda há espaço. O espaço pode ser estreito. A visita o ocupa por inteiro.",
      "O aroma desta vela é de mesa posta: vinho, canela, fruta escura, o doce que fica quando a ceia aquieta. Acenda. Deixe a chama baixa e firme, como a estrela quando enfim descansa sobre o telhado.",
      "Nesta noite, a casa pode ser Belém. Um canto quieto basta. A luz aceita ficar.",
    ],
    aroma: "Vinho tinto",
    notes: [
      ["Notas de saída", "Vinho, Canela, Notas Lactônicas"],
      ["Notas de corpo", "Cravo, Ameixa, Morango"],
      ["Notas de fundo", "Benjoim, Caramelo, Fava Tonka"],
    ],
    alt: "Etiqueta da vela Belém: presépio em silhueta e o nome em caligrafia creme, sobre vermelho.",
  },
  {
    slug: "grande-alegria",
    dir: "pages/natal-2026-grande-alegria",
    route: "# route: /natal-2026/grande-alegria/",
    field: "#f1eee7",
    ink: "#4a342c",
    colorScheme: "light",
    accent: "#a8573c",
    h1: "Grande Alegria",
    epigraph: "Eu vos anuncio uma grande alegria.",
    cite: "Lucas 2, 10",
    paragraphs: [
      "A notícia chegou de noite, a quem estava acordado no campo.",
      "Pastores, o rebanho, o céu aberto. A grande alegria do Natal entrou pelo escuro: uma casa, uma estrela, uma igreja pequena no alto da vila. A luz visita o que já estava ali — a rua, a janela, a mesa posta.",
      "Acenda a vela. Laranja e canela caminham juntos. O cítrico abre a sala; a canela permanece, quente, depois que a primeira impressão passa. Deixe o aroma ir até o fundo do cômodo.",
      "A frase cabe nesta chama. Grande alegria. Foi anunciada para todo o povo e, nesta noite, encontra quem ficou na sala, com a vela acesa.",
    ],
    aroma: "Laranja & Canela",
    notes: [
      ["Notas de saída", "Limão, Bergamota, Laranja"],
      ["Notas de corpo", "Eucalipto, Rosa, Gengibre, Canela"],
      ["Notas de fundo", "Cravo"],
    ],
    alt: "Etiqueta da vela Grande Alegria: sinos, folhagens e estrelas, com o nome em caligrafia vermelha sobre creme.",
  },
  {
    slug: "tesouros",
    dir: "pages/natal-2026-tesouros",
    route: "# route: /natal-2026/tesouros/",
    field: "#5d6f49",
    ink: "#fffaf3",
    colorScheme: "dark",
    accent: "#fffaf3",
    h1: "Tesouros",
    epigraph: "Abrindo os seus tesouros, ofertaram-lhe dádivas.",
    cite: "Mateus 2, 11",
    paragraphs: [
      "Havia uma estrada longa, e havia o que cabia nas mãos.",
      "Os magos seguiram a estrela com ouro, incenso e mirra. Noite após noite, o tesouro deixou de ser reserva. Diante da criança, virou oferta. Ajoelharam numa casa pequena e deixaram ali o que tinham de mais raro.",
      "Cedro e mirra guardam essa travessia: a madeira que dura, a resina que se dá por inteiro. Acenda a vela e acompanhe o aroma como quem acompanha uma estrada no escuro — uma linha só, sem atalho.",
      "Veja, em silêncio, o que você traz. O que é de fato seu. O que pode ser colocado diante do menino. Chegar já é o começo do presente.",
    ],
    aroma: "Cedro & Mirra",
    notes: [
      ["Notas de saída", "Notas cítricas, mirra"],
      ["Notas de corpo", "Incenso"],
      ["Notas de fundo", "Âmbar, cedro"],
    ],
    alt: "Etiqueta da vela Tesouros: árvore de Natal, presentes e o nome em caligrafia creme, sobre verde.",
  },
];

const failures = [];
function expect(cond, message) {
  if (!cond) failures.push(message);
}

function rgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function normColor(value) {
  return String(value).replace(/\s+/g, "").toLowerCase();
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function serve(dir) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".js": "text/javascript",
    ".png": "image/png",
    ".ico": "image/x-icon",
  };
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      let path = join(dir, decodeURIComponent(url.pathname));
      try {
        const body = readFileSync(path);
        res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end("missing");
      }
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let next = 1;
  const pending = new Map();
  const waits = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else {
      for (const wait of [...waits]) wait(msg);
    }
  });
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", () => {
      resolve({
        send(method, params = {}, sessionId) {
          const id = next++;
          return new Promise((res, rej) => {
            pending.set(id, { resolve: res, reject: rej });
            const payload = { id, method, params };
            if (sessionId) payload.sessionId = sessionId;
            ws.send(JSON.stringify(payload));
          });
        },
        until(pred) {
          return new Promise((res) => {
            const wait = (msg) => {
              if (!pred(msg)) return;
              waits.splice(waits.indexOf(wait), 1);
              res(msg);
            };
            waits.push(wait);
          });
        },
        close() {
          ws.close();
        },
      });
    });
    ws.addEventListener("error", reject);
  });
}

async function waitFor(url) {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch {
      /* chrome is still booting */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`chrome did not open ${url}`);
}

function measure() {
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const epi = document.querySelector(".epigraph");
  const cite = epi.querySelector("cite");
  const verse = [...epi.childNodes]
    .filter((node) => node.nodeType === 3)
    .map((node) => node.textContent)
    .join(" ");
  const h1 = document.querySelector("h1");
  const h1Style = getComputedStyle(h1);
  const img = document.querySelector("figure.label img");
  const imgBox = img.getBoundingClientRect();
  const h1Box = h1.getBoundingClientRect();
  const epiBox = epi.getBoundingClientRect();
  const firstP = document.querySelector(".meditation p");
  const svgs = [...document.querySelectorAll("svg")];
  const between = svgs.filter((svg) => {
    if (epi.contains(svg) || svg.contains(epi) || firstP.contains(svg)) return false;
    const after = epi.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_FOLLOWING;
    const before = firstP.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_PRECEDING;
    return after && before;
  });
  const flame = between[0] || null;
  const path = flame ? flame.querySelector("path") : null;
  const nodes = [
    document.querySelector("header .brand"),
    document.querySelector("header .edition"),
    img,
    document.querySelector(".reading .kicker"),
    h1,
    epi,
    flame,
    ...document.querySelectorAll(".meditation p"),
    document.querySelector("#vela-titulo"),
    ...document.querySelectorAll(".pyramid div"),
    document.querySelector(".weight"),
    document.querySelector("footer .brand"),
    document.querySelector("footer .edition"),
  ];
  let orderOk = nodes.every(Boolean);
  for (let i = 1; orderOk && i < nodes.length; i += 1) {
    const pos = nodes[i - 1].compareDocumentPosition(nodes[i]);
    const follows = pos & Node.DOCUMENT_POSITION_FOLLOWING;
    const inside = pos & (Node.DOCUMENT_POSITION_CONTAINED_BY | Node.DOCUMENT_POSITION_CONTAINS);
    orderOk = Boolean(follows) && !inside;
  }
  const de = document.documentElement;
  return {
    bg: getComputedStyle(document.body).backgroundColor,
    meditationColors: [...document.querySelectorAll(".meditation p")].map(
      (paragraph) => getComputedStyle(paragraph).color,
    ),
    fontLoaded: document.fonts.check(
      `${h1Style.fontStyle} ${h1Style.fontWeight} ${h1Style.fontSize} "Cormorant Garamond"`,
    ),
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
    themeColor: document.querySelector('meta[name="theme-color"]').content,
    fontFamily: h1Style.fontFamily,
    fontStyle: h1Style.fontStyle,
    fontSize: Number.parseFloat(h1Style.fontSize),
    greatVibes: /great\s*vibes/i.test(document.documentElement.outerHTML),
    sparkleCount: document.documentElement.innerHTML.split("M12 0l1.35 9.15L22.5 12").length - 1,
    orderOk,
    labelSrc: img.getAttribute("src"),
    insetLeft: imgBox.left,
    insetRight: window.innerWidth - imgBox.right,
    scrollWidth: de.scrollWidth,
    clientWidth: de.clientWidth,
    innerWidth: window.innerWidth,
    h1Left: h1Box.left,
    h1Right: h1Box.right,
    epigraphLeft: epiBox.left,
    epigraphRight: epiBox.right,
    flameCount: between.length,
    svgCount: svgs.length,
    ariaHidden: flame ? flame.getAttribute("aria-hidden") : null,
    flameHeight: flame ? flame.getBoundingClientRect().height : 0,
    pathD: path ? path.getAttribute("d") : null,
    fill: path ? getComputedStyle(path).fill : null,
    notes: [...document.querySelectorAll(".pyramid div")].map((el) => {
      const box = el.getBoundingClientRect();
      return {
        dt: norm(el.querySelector("dt").textContent),
        dd: norm(el.querySelector("dd").textContent),
        top: box.top,
        bottom: box.bottom,
        left: box.left,
      };
    }),
    h1: norm(h1.textContent),
    epigraph: norm(verse),
    cite: norm(cite.textContent),
    paragraphs: [...document.querySelectorAll(".meditation p")].map((p) => norm(p.textContent)),
    aroma: norm(document.querySelector(".aroma-name").textContent),
    alt: img.getAttribute("alt"),
    weight: norm(document.querySelector(".weight").textContent),
    kicker: norm(document.querySelector(".reading .kicker").textContent),
    heading: norm(document.querySelector("#vela-titulo").textContent),
    aromaKicker: norm(document.querySelector(".aroma .kicker").textContent),
    pyramid: norm(document.querySelector(".pyramid-kicker").textContent),
    headerBrand: norm(document.querySelector("header .brand").textContent),
    headerEdition: norm(document.querySelector("header .edition").textContent),
    footerBrand: norm(document.querySelector("footer .brand").textContent),
    footerEdition: norm(document.querySelector("footer .edition").textContent),
    skip: norm(document.querySelector("a.skip").textContent),
  };
}

function activateSkip() {
  const link = document.querySelector("a.skip");
  link.focus();
  link.click();
  return document.activeElement ? document.activeElement.id : "";
}

async function breakImage() {
  const img = document.querySelector("figure.label img");
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("image error did not fire")), 3000);
    img.addEventListener(
      "error",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    img.src = "assets/does-not-exist.jpg";
  });
  const style = getComputedStyle(img);
  return {
    alt: img.getAttribute("alt"),
    connected: img.isConnected,
    display: style.display,
    visibility: style.visibility,
    clientWidth: img.clientWidth,
    clientHeight: img.clientHeight,
  };
}

async function evaluate(page, expression) {
  const result = await page.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    const text = result.exceptionDetails.text || "evaluate failed";
    const desc = result.exceptionDetails.exception?.description || "";
    throw new Error(`${text} ${desc}`);
  }
  return result.result.value;
}

async function openPage(page, url, width) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  const loaded = page.until((msg) => msg.method === "Page.loadEventFired");
  await page.send("Page.navigate", { url });
  await loaded;
  await evaluate(page, "document.fonts.ready");
  await evaluate(
    page,
    "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
  );
}

function checkStatic(reading) {
  const html = readFileSync(join(root, reading.dir, "index.html"), "utf8");
  const toml = readFileSync(join(root, reading.dir, "netlify.toml"), "utf8");
  expect(toml.split("\n")[0] === reading.route, `${reading.slug} route is ${toml.split("\n")[0]}`);
  expect(!html.includes(sparkle), `${reading.slug} HTML still contains the sparkle path`);
  expect(!/great\s*\+?\s*vibes/i.test(html), `${reading.slug} still requests Great Vibes`);
}

function checkMeasure(reading, sample, width) {
  const where = `${reading.slug} at ${width}px`;
  expect(normColor(sample.bg) === normColor(rgb(reading.field)), `${where} background ${sample.bg}`);
  const ink = normColor(rgb(reading.ink));
  expect(
    sample.meditationColors.length === reading.paragraphs.length &&
      sample.meditationColors.every((color) => normColor(color) === ink),
    `${where} meditation ${(sample.meditationColors || []).join(" ")}`,
  );
  expect(sample.colorScheme === reading.colorScheme, `${where} color-scheme ${sample.colorScheme}`);
  expect(sample.themeColor.toLowerCase() === reading.field, `${where} theme-color ${sample.themeColor}`);
  const firstFamily = sample.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
  expect(firstFamily === "Cormorant Garamond", `${where} font ${sample.fontFamily}`);
  expect(sample.fontLoaded === true, `${where} Cormorant Garamond did not load`);
  expect(sample.fontStyle === "italic", `${where} font-style ${sample.fontStyle}`);
  expect(sample.greatVibes === false, `${where} still mentions Great Vibes`);
  const [min, max] = width === 1280 ? [40, 72] : [32, 56];
  expect(
    sample.fontSize >= min && sample.fontSize <= max,
    `${where} h1 is ${sample.fontSize}px, expected ${min}-${max}`,
  );
  expect(sample.insetLeft >= 20, `${where} label left inset ${sample.insetLeft}`);
  expect(sample.insetRight >= 20, `${where} label right inset ${sample.insetRight}`);
  expect(
    sample.scrollWidth <= sample.clientWidth,
    `${where} scrolls horizontally ${sample.scrollWidth}>${sample.clientWidth}`,
  );
  expect(sample.h1Left >= -1 && sample.h1Right <= sample.innerWidth + 1, `${where} h1 leaves the viewport`);
  expect(
    sample.epigraphLeft >= -1 && sample.epigraphRight <= sample.innerWidth + 1,
    `${where} epigraph leaves the viewport`,
  );
  if (width !== 1280) return;
  expect(sample.orderOk, `${reading.slug} document order is wrong`);
  expect(sample.labelSrc === "assets/label.jpg", `${reading.slug} label src ${sample.labelSrc}`);
  expect(sample.sparkleCount === 0, `${reading.slug} rendered sparkle count ${sample.sparkleCount}`);
  expect(sample.svgCount === 1 && sample.flameCount === 1, `${reading.slug} flame count ${sample.flameCount}`);
  expect(sample.ariaHidden === "true", `${reading.slug} aria-hidden ${sample.ariaHidden}`);
  expect(sample.flameHeight >= 16, `${reading.slug} flame is ${sample.flameHeight}px tall`);
  expect(sample.pathD === markPath, `${reading.slug} flame path does not match the house mark`);
  expect(normColor(sample.fill) === normColor(rgb(reading.accent)), `${reading.slug} flame fill ${sample.fill}`);
  expect(
    sample.notes.map((note) => note.dt).join("|") === "Notas de saída|Notas de corpo|Notas de fundo",
    `${reading.slug} note order ${sample.notes.map((note) => note.dt).join("|")}`,
  );
  for (let i = 1; i < sample.notes.length; i += 1) {
    expect(
      sample.notes[i].top >= sample.notes[i - 1].bottom - 1,
      `${reading.slug} notes sit side by side`,
    );
    expect(
      Math.abs(sample.notes[i].left - sample.notes[0].left) <= 2,
      `${reading.slug} note columns differ`,
    );
  }
  expect(sample.h1 === reading.h1, `${reading.slug} h1 ${sample.h1}`);
  expect(sample.epigraph === reading.epigraph, `${reading.slug} epigraph ${sample.epigraph}`);
  expect(sample.cite === reading.cite, `${reading.slug} cite ${sample.cite}`);
  expect(
    sample.paragraphs.join("\n") === reading.paragraphs.join("\n"),
    `${reading.slug} meditation\n${sample.paragraphs.join("\n")}`,
  );
  expect(sample.aroma === reading.aroma, `${reading.slug} aroma ${sample.aroma}`);
  expect(
    sample.notes.map((note) => note.dd).join("\n") === reading.notes.map((note) => note[1]).join("\n"),
    `${reading.slug} note text`,
  );
  expect(sample.alt === reading.alt, `${reading.slug} alt ${sample.alt}`);
  expect(sample.weight === shared.weight, `${reading.slug} weight ${sample.weight}`);
  expect(sample.kicker === shared.kicker, `${reading.slug} kicker ${sample.kicker}`);
  expect(sample.heading === shared.heading, `${reading.slug} heading ${sample.heading}`);
  expect(sample.aromaKicker === shared.aromaKicker, `${reading.slug} aroma kicker`);
  expect(sample.pyramid === shared.pyramid, `${reading.slug} pyramid kicker ${sample.pyramid}`);
  expect(sample.headerBrand === shared.brand && sample.footerBrand === shared.brand, `${reading.slug} brand`);
  expect(
    sample.headerEdition === shared.edition && sample.footerEdition === shared.edition,
    `${reading.slug} edition`,
  );
  expect(sample.skip === shared.skip, `${reading.slug} skip ${sample.skip}`);
}

async function main() {
  for (const reading of readings) checkStatic(reading);
  const protectedPaths = [
    "pages/institutional",
    "pages/natal-2026-belem/assets",
    "pages/natal-2026-grande-alegria/assets",
    "pages/natal-2026-tesouros/assets",
  ];
  const diff = spawnSync(
    "git",
    ["diff", "--name-only", featureBase, "HEAD", "--", ...protectedPaths],
    { cwd: root, encoding: "utf8" },
  );
  const dirty = spawnSync("git", ["status", "--porcelain", "--", ...protectedPaths], {
    cwd: root,
    encoding: "utf8",
  });
  expect(
    diff.status === 0 && dirty.status === 0 && diff.stdout.trim() === "" && dirty.stdout.trim() === "",
    `protected files changed:\n${diff.stdout}${dirty.stdout}`,
  );

  const http = await serve(root);
  const { port: httpPort } = http.address();
  const debugPort = await freePort();
  const profile = mkdtempSync(join(tmpdir(), "natal-reading-"));
  const chrome = spawn(
    chromeBin,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-allow-origins=*",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  try {
    const version = await waitFor(`http://127.0.0.1:${debugPort}/json/version`);
    const browser = await connect(version.webSocketDebuggerUrl);
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
    const target = targets.find((item) => item.id === targetId);
    const page = await connect(target.webSocketDebuggerUrl);
    await page.send("Page.enable");
    for (const reading of readings) {
      const url = `http://127.0.0.1:${httpPort}/${reading.dir}/index.html`;
      await openPage(page, url, 1280);
      checkMeasure(reading, await evaluate(page, `(${measure.toString()})()`), 1280);
      const focusId = await evaluate(page, `(${activateSkip.toString()})()`);
      expect(focusId === "conteudo", `${reading.slug} skip focus is ${focusId}`);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 1100,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await evaluate(
        page,
        "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
      );
      checkMeasure(reading, await evaluate(page, `(${measure.toString()})()`), 390);
      const broken = await evaluate(page, `(${breakImage.toString()})()`);
      expect(broken.alt === reading.alt, `${reading.slug} broken alt ${broken.alt}`);
      expect(broken.connected, `${reading.slug} removed the label when it failed`);
      expect(broken.display !== "none" && broken.visibility !== "hidden", `${reading.slug} hides a broken label`);
      expect(broken.clientWidth > 0 && broken.clientHeight > 0, `${reading.slug} broken box ${broken.clientWidth}x${broken.clientHeight}`);
    }
    page.close();
    browser.close();
  } finally {
    chrome.kill();
    http.close();
    await new Promise((resolve) => setTimeout(resolve, 300));
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      /* Chrome may still be releasing the profile. */
    }
  }

  if (failures.length) {
    for (const failure of failures) console.error(`not ok ${failure}`);
    process.exit(1);
  }
  console.log("ok C1 fields #962e23 #f1eee7 #5d6f49");
  console.log("ok C2 390px 1280px inset 20px no-horizontal-scroll");
  console.log("ok C3 Cormorant Garamond italic 1280px 40-72 390px 32-56 no-Great-Vibes");
  console.log("ok C4 document-order mast label kicker h1 epigraph flame meditation scent footer");
  console.log("ok C5 sparkle-path count 0");
  console.log("ok C6 flame 1 aria-hidden true fills #fffaf3 #a8573c #fffaf3");
  console.log("ok C7 notes stacked at 1280px");
  console.log("ok C8 copy character-for-character");
  console.log("ok C9 skip-link focus conteudo");
  console.log("ok C10 broken-image alt shown");
  console.log("ok C11 routes /natal-2026/belem/ /natal-2026/grande-alegria/ /natal-2026/tesouros/");
  console.log("ok C12 institutional unchanged assets unchanged");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
