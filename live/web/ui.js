"use strict";
const $ = (id) => document.getElementById(id);
const paths = {
  terminal: "M4 5l7 7-7 7m9-1h8",
  diagonal: "M6 18L18 6M7 6h11v11",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  box: "M3 4h18v5H3z M5 9v11h14V9 M10 13h4",
  list: "M8 5h13M8 12h13M8 19h13 M3 5h.5 M3 12h.5 M3 19h.5",
  expand: "M3 9V3h6 M15 3h6v6M21 15v6h-6M9 21H3v-6",
  play: "M6 4Q6 2 8 3L20 11Q21 12 20 13L8 21Q6 22 6 20Z",
  x: "M6 6l12 12M6 18 18 6",
  plus: "M12 5v14M5 12h14",
  arrow: "M3 12h17M14 6l6 6-6 6",
  next: "M9 6l6 6-6 6",
  download: "M4 16v4h16v-4M12 3v12M7 10l5 5 5-5",
  shield: "M12 2l8 3v7c0 5-4 8-8 10-4-2-8-5-8-10V5z M8.6 12l2.4 2.5 4.8-5",
  database:
    "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  clock: "M12 2a10 10 0 1 0 .01 0M12 6v6l4 2",
  timer: "M12 5a8.5 8.5 0 1 0 .01 0M10 2h4M12 5V2M18 7l2-2M12 13l3-4",
  radio:
    "M12 10a2 2 0 1 0 .01 0M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16",
  server:
    "M4 3h16q1 0 1 1v5q0 1-1 1H4q-1 0-1-1V4q0-1 1-1Z M4 14h16q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1ZM7 6.5h.2M7 17.5h.2",
  restore: "M3 12a9 9 0 1 1 3 6.7M3 5v7h7M12 8v5l3 2",
  alert:
    "M10.5 4a1.7 1.7 0 0 1 3 0L22 19q.7 2-1.6 2H3.5q-2.2 0-1.5-2ZM12 9v5M12 17v.2",
  check: "M12 2a10 10 0 1 0 .01 0M7.5 12l3 3 6-6",
  power: "M12 2v10M7 5a9 9 0 1 0 10 0",
  pause: "M7 4h3v16H7zM14 4h3v16h-3z",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3M12 14v3",
};
function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
document
  .querySelectorAll("[data-ico]")
  .forEach((n) => n.insertAdjacentHTML("afterbegin", icon(n.dataset.ico)));
document
  .querySelectorAll("[data-end]")
  .forEach((n) => n.insertAdjacentHTML("beforeend", icon(n.dataset.end)));
const html = (id, s) => {
  if ($(id)._last !== s) {
    $(id).innerHTML = s;
    $(id)._last = s;
  }
};
const escape = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const time = (t) => (t ? new Date(t * 1000).toLocaleTimeString("ru-RU") : "—");
const date = (t) =>
  new Date(t * 1000).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
  });
const num = (n) => (n == null ? "—" : n.toLocaleString("ru-RU"));
const size = (n) => (n ? num(Math.round(n / 102.4) / 10) : "—");
const badge = (name, color) =>
  `<span class="badge" style="--tone:${color}">${icon(name)}</span>`;
const flag = (text, level = "ok") =>
  `<span class="flag" style="--state:var(--${level})"><i></i>${text}</span>`;
const btn = (a, t, i, cls = "") =>
  `<button class="${cls}" data-act="${a}">${icon(i)}${t}</button>`;
let s = null,
  view = "overview",
  filter = "all",
  modal = "",
  pending = false,
  timer,
  offline = true;
function toast(message) {
  $("toast").textContent = message;
  $("toast").className = "show";
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").className = ""), 4000);
}
function route() {
  view = ["archives", "events"].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "overview";
  for (const id of ["archives", "overview", "events"])
    $(id).hidden = view !== id;
  document
    .querySelectorAll("nav a")
    .forEach((n) => n.classList.toggle("active", n.hash === "#" + view));
  $("dialog").close();
  scrollTo(0, 0);
  draw();
}
function events(list, full = false) {
  return (
    list
      .map(
        (e) =>
          `<div class="row" style="--level:var(--${e.level})"><time>${full ? date(e.ts) + " · " : ""}${time(e.ts)}</time><span class="eventIcon">${icon(e.level === "bad" ? "alert" : { backup: "box", restore: "check", snmp: "radio", demo: "play", trap: "alert" }[e.kind])}</span><div class="text"><strong>${escape(e.title)}</strong><small>${escape(e.detail)}</small></div></div>`,
      )
      .join("") || '<p class="empty">Событий пока нет.</p>'
  );
}
function service(title, sub, up) {
  return `<div class="service"><i style="color:var(--${offline ? "muted" : up ? "ok" : "bad"})"></i><div>${title}<small>${offline ? "Нет связи" : sub}</small></div></div>`;
}
let track = "duration_ms";
function historyChart() {
  const data = s.archives.slice(0, 20).reverse(),
    last = data.at(-1);
  $("runs").textContent = data.length > 1 ? "· " + data.length : "";
  function tab(key, label, value, unit) {
    return `<button data-track="${key}" aria-pressed="${key === track}">${label}<strong>${value} <small>${unit}</small></strong></button>`;
  }
  html(
    "plotTabs",
    tab("duration_ms", "Длительность", num(last?.duration_ms), "мс") +
      tab("bytes", "Размер архива", num(last?.bytes), "Б"),
  );
  if (!last) {
    html("plot", '<p class="empty">Ждём первую копию.</p>');
    return;
  }
  if (data.length === 1) {
    html(
      "plot",
      `<button class="receipt" data-id="${last.id}" data-modal="archive">${icon("lock")}<span>Первая копия · ${time(last.finished)}<small>Откройте архив для сверки. График появится после второй копии.</small></span>${icon("next")}</button>`,
    );
    return;
  }
  const value = (a) => a[track],
    max = Math.max(...data.map(value)),
    min = Math.min(...data.map(value));
  const isTime = track === "duration_ms",
    unit = isTime ? "мс" : "Б";
  const step = Math.max(1, Math.ceil((max - min) / 3));
  const low = Math.max(0, Math.floor((max + min - 4 * step) / 2)),
    high = low + step * 4;
  const x = (i) => (data.length === 1 ? 50 : (100 * i) / (data.length - 1));
  const y = (a) => (100 * (high - value(a))) / (high - low);
  const dots = data.map((a, i) => `${x(i)},${y(a)}`).join(" ");
  let plot = `<div class="axis">${[4, 3, 2, 1, 0].map((i) => `<span>${num(low + i * step)}</span>`).join("")}</div>
    <div class="graph">${[0, 25, 50, 75, 100].map((t) => `<div class="gridline" style="top:${t}%"></div>`).join("")}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
     <defs><linearGradient id="tint" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#527cff" stop-opacity=".33"/><stop offset="1" stop-color="#527cff" stop-opacity=".02"/></linearGradient></defs>
     ${data.length > 1 ? `<polygon points="0,100 ${dots} 100,100" fill="url(#tint)"/><polyline points="${dots}" stroke="#78a1ff" stroke-width="2.4" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>` : ""}
    </svg>`;
  const every = Math.max(
    1,
    Math.ceil((data.length - 1) / (innerWidth < 620 ? 2 : 4)),
  );
  data.forEach((a, i) => {
    const tip = `${date(a.finished)} · ${time(a.finished)} · ${num(value(a))} ${unit}`;
    plot += `<button class="point ${i === data.length - 1 ? "last" : ""}" style="left:${x(i)}%;top:${y(a)}%;--move:${x(i) < 20 ? "-12%" : x(i) > 80 ? "-88%" : "-50%"}" data-id="${a.id}" data-modal="archive" aria-label="${tip}"><span>${tip}</span></button>`;
    if (
      (i % every === 0 && data.length - 1 - i >= every / 2) ||
      i === data.length - 1
    )
      plot += `<time style="left:${x(i)}%">${time(a.finished)}</time>`;
  });
  html("plot", plot + "</div>");
}
function diagram(done, failed) {
  const stack = (x) => `<g transform="translate(${x},6)">
    <path d="M1 10v43c0 12 62 12 62 0V10" fill="url(#cylinder)"/>
    <path d="M1 24c0 12 62 12 62 0M1 38c0 12 62 12 62 0" fill="none"/>
    <ellipse cx="32" cy="10" rx="31" ry="9.5" fill="#192942"/>
    <path d="M12 24l4 1m-4 13 4 1m-4 13 4 1" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
  </g>`;
  return `<svg class="pair" viewBox="0 0 310 78" aria-hidden="true" fill="none">
   <defs><linearGradient id="cylinder"><stop stop-color="#1f375a"/><stop offset=".48" stop-color="#132541"/><stop offset="1" stop-color="#0e1624"/></linearGradient></defs>
   <g stroke="#6b92dc" stroke-width="1.4">${stack(9)}${stack(237)}</g>
   <path d="M82 40H133M177 40H227" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 5"/>
   <circle cx="155" cy="40" r="17" stroke="currentColor" fill="currentColor" fill-opacity=".09"/>
   <path d="${done ? "M148 40l5 5 9-10" : failed ? "M150 35l10 10M160 35l-10 10" : "M148 40h14"}" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
   </svg>`;
}
function proofView(verified, r, last, matches) {
  let pendingCheck = s.verifying || !matches;
  const good = verified && !pendingCheck;

  const tint = pendingCheck ? "blue" : good ? "ok" : "bad";
  html(
    "metrics",
    `<button class="proof" data-modal="proof" style="--tint:var(--${tint})">
   <span class="total">${num(matches ? r.count : null)} <small>из ${num(last?.count)} строк</small></span>
   <span class="diagram">${diagram(good, !pendingCheck && !verified)}</span>
   <span class="legend"><span>Источник</span><span>Копия</span></span>
   <span class="result">${icon(good ? "check" : pendingCheck ? "clock" : "alert")}${pendingCheck ? (!s.restore ? "Нет связи" : !last ? "Ждём копию" : "Идёт сверка") : good ? "SHA-256 совпадает" : "Ошибка проверки"}${icon("next")}</span>
  </button>`,
  );
}
function indicators(m, trap) {
  const ok = !offline && m && s.snmp === "up" && s.now - s.sampled <= 8;
  const val = (name, v, tone = "") =>
    `<div><span>${name}</span><b class="${tone}">${v}</b></div>`;
  const active =
    trap &&
    m &&
    !m.ok &&
    trap.code === m.code &&
    Math.abs(trap.ts - m.finished) < 5;
  html(
    "snmp",
    val(
      "Статус GET",
      offline
        ? "—"
        : s.alert === "invalid"
          ? "Ошибка метрик"
          : ok
            ? "Есть ответ"
            : "Нет ответа",
      ok ? "success" : "error",
    ) +
      val(
        "Код попытки",
        ok ? `${m.code} · ${escape(m.reason)}` : "—",
        ok && m.code ? "error" : "",
      ) +
      val("Последний успех", ok ? time(m.last_success) : "—") +
      val(
        "Приёмник трапов",
        offline ? "—" : s.receiver ? "Активен" : "Отключён",
        !s.receiver ? "error" : "",
      ) +
      val(
        "Последний трап",
        trap ? `${date(trap.ts)} · ${time(trap.ts)}` : "Не поступал",
        active ? "error" : "",
      ),
  );
}
function overview() {
  const m = s.metric,
    r = s.result,
    last = s.latest,
    trap = s.traps[0];
  const matches = r && last && r.id === last.id,
    verified = matches && r.ok;
  const trouble = !s.db || s.paused || s.alert || !s.receiver;
  const left = Math.max(0, s.next - s.now);
  let kind = "ok",
    headline = "Данные под защитой",
    lead = `Копия в ${time(last?.stamp)} · Следующая через ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  if (offline) {
    kind = "bad";
    headline = "Монитор недоступен";
    lead = "Проверьте Docker Desktop. Показаны последние известные данные.";
  } else if (!s.source || (!last && s.now - s.started < 30 && !m)) {
    const loading = s.now - s.started < 45;
    kind = loading ? "info" : "bad";
    headline = loading ? "Запуск стенда" : "Нет данных от источника";
    lead = loading
      ? "Ждём ответ от MySQL и первую резервную копию."
      : "Проверьте контейнер source в Docker Desktop.";
  } else if (!s.db || s.alert === "failure") {
    kind = "bad";
    headline = s.db ? "Ошибка копирования" : "MySQL недоступна";
    const received =
      trap &&
      m &&
      !m.ok &&
      trap.code === m.code &&
      Math.abs(trap.ts - m.finished) < 5;
    lead = received
      ? `Получен SNMP-трап · ${escape(trap.reason)} · код ${trap.code}`
      : m && !m.ok
        ? `${escape(m.reason)} · код ${m.code} · Трап не получен`
        : "Ждём результат опроса и уведомление от сервера.";
  } else if (
    !s.receiver ||
    s.alert === "unreachable" ||
    s.alert === "invalid" ||
    !s.sampled ||
    s.now - s.sampled > 8
  ) {
    kind = "bad";
    headline = !s.receiver
      ? "Приёмник отключён"
      : s.alert === "invalid"
        ? "Ошибка метрик SNMP"
        : "Нет ответа SNMP";
    lead = "Проверьте службу мониторинга. Данные опроса недоступны.";
  } else if (!s.restore) {
    kind = "bad";
    headline = "Проверка недоступна";
    lead = "Нет ответа от контейнера восстановления.";
  } else if (s.alert === "late") {
    kind = "warn";
    headline = "Копия устарела";
    lead = `SNMP отвечает · Возраст ${s.now - m.last_success} с при лимите ${s.limit} с`;
  } else if (s.paused) {
    kind = "warn";
    headline = "Расписание на паузе";
    lead = `До тревоги о пропуске ${Math.max(0, 9 - s.now + (m?.last_success || 0))} с · SNMP продолжает опрос`;
  } else if (
    s.busy ||
    !matches ||
    s.verifying ||
    !m ||
    m.finished !== last.stamp
  ) {
    kind = "info";
    headline = "Обновляем статус";
    lead = "Ждём результат восстановления и свежие метрики SNMP.";
  } else if (!verified) {
    kind = "bad";
    headline = "Копия не проверена";
    lead = "Пробный импорт или сравнение данных завершились ошибкой.";
  }
  $("hero").className = "hero " + kind;
  html(
    "statusIcon",
    icon(kind === "ok" ? "check" : kind === "info" ? "clock" : "alert"),
  );
  if ($("headline").textContent !== headline)
    $("headline").textContent = headline;
  $("lead").textContent = lead;
  html(
    "actions",
    (trouble && s.source
      ? btn("resume", "Вернуть в норму", "power", "lime")
      : btn("backup", "Создать копию", "plus", "lime")) +
      btn("verify", "Проверить копию", "shield"),
  );
  historyChart();
  proofView(verified, r, last, matches);
  html("recent", events(s.events.slice(0, 4)));
  indicators(m, trap);
}
function draw() {
  if (!s) return;
  if (view === "overview") overview();
  if (view === "events") {
    document
      .querySelectorAll("[data-filter]")
      .forEach((n) =>
        n.classList.toggle("active", n.dataset.filter === filter),
      );
    html(
      "eventList",
      events(
        s.events.filter(
          (e) =>
            filter === "all" ||
            filter === e.kind ||
            (filter === "snmp" && e.kind === "trap") ||
            (filter === "errors" && ["warn", "bad"].includes(e.level)),
        ),
        true,
      ),
    );
  }
  if (view === "archives") {
    html(
      "archiveList",
      s.archives
        .map(
          (a) =>
            `<button class="entry" data-modal="archive" data-id="${a.id}"><span><small>${date(a.finished)} · shop</small>${time(a.finished)}</span><span><small>Размер</small>${size(a.bytes)} КиБ</span><span><small>Бэкап</small>${a.duration_ms} мс</span>${a.check?.ok ? flag("Проверено") : flag(a.check ? "Ошибка" : "Нет проверки", "warn")}${icon("next")}</button>`,
        )
        .join("") || '<p class="empty">Ждём первую копию.</p>',
    );
  }
  $("env").textContent =
    `Альт ${s.os}   ·   MySQL ${s.mysqlVersion}   ·   Net-SNMP ${s.snmpVersion}`;
  $("archiveCount").textContent = s.archives.length;
  const online = s.snmp === "up" && s.now - s.sampled <= 8;
  html(
    "services",
    service("MySQL", s.db ? "База shop" : "Нет связи", s.db) +
      service(
        "Net-SNMP",
        online && s.receiver ? "Опрос и трапы" : "Нет связи",
        online && s.receiver,
      ) +
      service(
        "Восстановление",
        !s.restore
          ? "Нет связи"
          : s.verifying
            ? "Импорт данных"
            : "Изолированная БД",
        s.restore,
      ),
  );
  html(
    "live",
    offline ? '<b class="error">Нет связи</b>' : `<i></i> ${time(s.now)}`,
  );
  $("refresh").textContent = offline
    ? "Опрос недоступен"
    : "Последний опрос · " + time(s.sampled);
  if ($("dialog").open && modal === "signal") signal();
  document
    .querySelectorAll("[data-act]")
    .forEach(
      (n) =>
        (n.disabled =
          offline ||
          pending ||
          !!s.busy ||
          !s.source ||
          s.verifying ||
          (n.dataset.act === "verify" && (!s.latest || !s.restore))),
    );
}
function signal() {
  const t = s.traps[0];
  const keepFocus = document.activeElement?.id === "save";
  html(
    "body",
    `<h2 id="modalHeading">Сигналы SNMP</h2>${offline ? flag("Нет связи · сохранённые данные", "warn") : flag(s.receiver ? "Приёмник активен" : "Приёмник отключён", s.receiver ? "ok" : "bad")}
 <h3>Последний опрос · ${time(s.sampled)}</h3><pre>${escape(s.raw || "Ждём ответ")}</pre>
 <h3>Последний трап${t ? " · " + date(t.ts) + " " + time(t.ts) : ""}</h3>
 ${t ? `<p>${escape(t.reason)} · код ${t.code} · UDP 11162</p><pre>${escape(t.raw).replaceAll("\t", "\n")}</pre>` : "<p>Трапов ещё не было.</p>"}
 <button id="save">${icon("download")}Скачать отчёт</button>`,
  );
  if (keepFocus) $("save").focus({ preventScroll: true });
}
function item(a, title, desc, ic, color) {
  return `<button class="item" data-act="${a}">${badge(ic, color)}<span><strong>${title}</strong><small>${desc}</small></span>${icon("next")}</button>`;
}
function show(name, id) {
  if (!s) return;
  modal = name;
  if (name === "signal") signal();
  else if (name === "cli") {
    html(
      "body",
      `<h2 id="modalHeading">Проверка в терминале</h2>
 <p>Откройте PowerShell или Терминал. Для сквозного теста нужен только Docker с загруженным образом стенда.</p>
 <h3>Сценарий без веб-панели</h3>
 <pre id="cmd">docker run --rm --network none --cap-drop ALL nightshift-alt:1.0 proof</pre>
 <button data-copy="cmd">Скопировать команду</button>
 <p>Две временные базы, сверка строк, остановка MySQL и получение трапа. На Windows можно запустить <b>proof.cmd</b>.</p>
 <h3>Опрос работающего стенда</h3>
 <pre id="poll">docker compose exec -T -e POLL_CONF=/tmp/night-poll -e POLL_HOST=source -e MAX_AGE=${s.paused ? 8 : s.interval + 30} monitor bash /app/bin/check.sh</pre>
 <button data-copy="poll">Скопировать команду</button>
 <p>Выполняйте из папки проекта. Сравните результат с ответом в разделе SNMP.</p>`,
    );
  } else if (name === "demo") {
    html(
      "body",
      `<div class="scene"><h2 id="modalHeading">Сценарии демо</h2><p>Команды действуют только на локальный стенд с тестовыми заказами.</p></div>
  ${item("outage", "Остановить MySQL", "Запустить бэкап и получить трап с кодом 20", "power", "#ff7e88")}
  ${item("pause", "Пропустить запуск", "Создать копию и остановить расписание. Порог 8 с", "pause", "#ffc568")}
  ${item("silence", "Отключить SNMP", "Проверить потерю связи при работающей базе", "radio", "#81b3ff")}
  ${item("resume", "Вернуть в норму", "Включить службы, расписание и создать копию", "restore", "#c0fb3b")}
  <div class="buttons"><button data-modal="signal" class="link">Показать ответ SNMP и последний трап ${icon("arrow")}</button></div>`,
    );
  } else {
    const a = id
      ? s.archives.find((v) => v.id === id)
      : name === "proof"
        ? s.latest
        : s.archives[0];
    const r =
      name === "proof" ? (s.result?.id === a?.id ? s.result : null) : a?.check;
    if (!a) return toast("Дождитесь создания первой копии");
    html(
      "body",
      `<h2 id="modalHeading">${name === "proof" ? "Сверка данных" : "Резервная копия"}</h2>
   ${r?.ok ? flag("Восстановление подтверждено") : flag(r ? "Проверка не пройдена" : "Ожидает проверки", "warn")}
   <p>${date(a.stamp)} · ${time(a.stamp)} · ${size(a.bytes)} КиБ · ${a.duration_ms} мс</p>
   <h3>Источник · ${num(a.count)} строк</h3><pre>UUID ${a.uuid}\nSHA-256 ${a.digest}</pre>
   <h3>Тестовая база · ${num(r?.count)} строк ${r ? "· " + time(r.ts) : ""}</h3><pre>${r ? `UUID ${r.uuid}\nSHA-256 ${r.digest}` : "Пока нет результата"}</pre>
   <p>Сравниваем id и label всех строк по порядку id на двух независимых экземплярах MySQL.</p>
   <h3>Зашифрованный архив</h3><pre>${a.id}/dump.sql.gz.age\nSHA-256 ${a.sha}</pre>
   ${a.id === s.latest?.id ? btn("verify", "Повторить проверку", "shield", "lime") : ""}`,
    );
  }
  if (!$("dialog").open) $("dialog").showModal();
  $("dialog").scrollTop = 0;
  draw();
}
async function refresh() {
  try {
    const res = await fetch("/api/state", {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) throw Error();
    s = await res.json();
    offline = false;
  } catch {
    offline = true;
    if (!s) {
      $("headline").textContent = "Нет связи с монитором";
      $("lead").textContent = "Проверяем подключение…";
    }
  }
  draw();
}
async function act(action) {
  if (pending) return;
  $("dialog").close();
  pending = true;
  draw();
  const token = s.result?.token;
  try {
    const res = await fetch("/api/" + action, {
      method: "POST",
      headers: { "X-Nightshift": "demo" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw Error();
    toast(
      {
        backup: "Создаём зашифрованную копию…",
        verify: "Импортируем архив во второй MySQL…",
        outage: "Останавливаем тестовую MySQL…",
        pause: "Ставим расписание на паузу…",
        silence: "Отключаем SNMP…",
        resume: "Возвращаем стенд в норму…",
      }[action],
    );
    for (let n = 0; n < 60; n++) {
      await new Promise((r) => setTimeout(r, 350));
      await refresh();
      if (
        !s.busy &&
        !s.verifying &&
        (!["verify", "backup", "resume"].includes(action) ||
          s.archives[0]?.check?.token === s.result?.token) &&
        (["outage", "silence"].includes(action) || s.result?.token !== token)
      )
        break;
    }
    if (!offline && !s.busy && !s.verifying) $("toast").className = "";
    if (action === "backup" && s.result?.token !== token && s.result?.ok)
      toast("Копия создана и проверена · " + time(s.latest.stamp));
    if (action === "verify" && s.result && s.result.token !== token) {
      toast(
        s.result.ok
          ? `Сверено ${num(s.result.count)} строк · SHA-256 совпадает`
          : "Ошибка восстановления",
      );
      if (
        view === "overview" &&
        !$("dialog").open &&
        s.archives[0]?.check?.token === s.result.token
      )
        show("proof");
    }
  } catch {
    toast("Не удалось передать команду. Проверьте доступность стенда.");
  } finally {
    pending = false;
    draw();
  }
}
function save() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(s, null, 2)], { type: "application/json" }),
  );
  a.download = "nightshift-" + s.now + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (e.target === $("dialog") && !e.target.querySelector("#body:hover"))
    $("dialog").close();
  if (!button) return;
  const d = button.dataset;
  if (d.act) act(d.act);
  if (d.copy)
    navigator.clipboard.writeText($(d.copy).textContent).then(
      () => (button.textContent = "Скопировано"),
      () => (button.textContent = "Выделите команду и скопируйте вручную"),
    );
  if (d.track) {
    track = d.track;
    historyChart();
    document
      .querySelector('[data-track="' + track + '"]')
      .focus({ preventScroll: true });
  }
  if (d.modal) show(d.modal, d.id);
  if (d.filter) {
    filter = d.filter;
    draw();
  }
  if (button.classList.contains("close")) $("dialog").close();
  if (button.id === "download" || button.id === "save") save();
  if (button.id === "expand")
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement
          .requestFullscreen()
          .catch(() => toast("Разверните окно браузера"));
});
window.addEventListener("resize", () => {
  if (s && view === "overview") historyChart();
});
window.addEventListener("hashchange", route);
route();
(async function loop() {
  if (!pending) await refresh();
  setTimeout(loop, 1000);
})();
