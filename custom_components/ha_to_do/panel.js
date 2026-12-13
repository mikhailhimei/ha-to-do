const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
class TaskLists extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    this.$ = (q) => root.querySelector(q);
    root.innerHTML = `<style>
 :host{display:block;height:100%;overflow:auto;background:var(--primary-background-color);color:var(--primary-text-color);font:16px/1.45 var(--primary-font-family,system-ui);--surface:var(--card-background-color,#fff);--line:var(--divider-color,#ddd);--accent:var(--primary-color,#079ac4)}
*{box-sizing:border-box}
[hidden]{display:none!important}
header,form,article,.row,label{display:flex;align-items:center;gap:10px}
header{background:var(--surface);position:sticky;top:0;z-index:2;border-bottom:1px solid var(--line);padding:7px 12px}
button,input,select{color:inherit;font:inherit;background:transparent;border:none;min-width:0}
button,select,label{cursor:pointer}
button{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;gap:8px;padding:8px;border-radius:24px;flex:none}
button:hover{background:color-mix(in srgb,currentColor 7%,transparent)}
button:disabled{opacity:.5;cursor:default}
#picker,.primary{background:var(--accent);color:var(--text-primary-color,#fff);border-radius:32px;font-weight:600}
#picker{margin-inline:auto;position:relative;max-width:calc(100% - 112px);min-width:0;display:flex;align-items:center;padding:9px 11px 9px 18px;gap:6px}
#picker span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#picker ha-icon{flex:none}
select{position:absolute;inset:0;width:100%;height:100%;opacity:0}
#picker:focus-within{outline:2px solid var(--primary-text-color);outline-offset:2px}
.row button,article button{margin-left:auto}
main{max-width:760px;margin:10px auto;padding:0 9px 100px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;overflow:hidden}
#add{background:color-mix(in srgb,currentColor 10%,transparent);margin:16px 16px 12px;padding:6px 8px 6px 16px;border-radius:5px 5px 0 0;border-bottom:1px solid var(--secondary-text-color)}
#add:focus-within{border-color:var(--accent)}
input{flex:1}
.group{padding:12px 10px 12px 17px}
.group+.group{border-top:1px solid var(--line)}
h2{font-size:16px;font-weight:600;margin:0;overflow-wrap:anywhere}
label{flex:1;min-width:0;min-height:44px}
article span{overflow-wrap:anywhere}
article button{color:var(--secondary-text-color);--mdc-icon-size:20px}
.done span{text-decoration:line-through}
input[type=checkbox]{flex:none;width:21px;height:21px;margin:0 1px 0 4px;accent-color:var(--accent)}
p,small{color:var(--secondary-text-color)}small{display:block}
p{margin:6px 0 12px;font-size:14px}
article.selected{background:color-mix(in srgb,var(--accent) 10%,transparent);border-radius:10px}
dialog{border:0;border-radius:20px;background:var(--surface);color:inherit;width:min(440px,95%);padding:20px;overflow-wrap:anywhere}
dialog::backdrop{background:#0007}
dialog h2{font-size:20px;margin-bottom:12px}
dialog button{width:100%;padding:12px;border-radius:14px}
#actions{display:grid;gap:10px}
#actions button,#cancel,header>button,.row button,article button,#add button{border:1px solid color-mix(in srgb,currentColor 48%,transparent)}
#actions button{background:color-mix(in srgb,currentColor 5%,transparent);font-weight:550}
#actions button.danger,article button{color:var(--error-color,#c73838);border-color:currentColor}
#actions button:hover:not(:disabled),#cancel:hover{background:color-mix(in srgb,currentColor 12%,transparent)}
#cancel{margin-top:16px;font-weight:600}
#picker,.primary{box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 35%,transparent)}
button:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
#category{display:grid;gap:10px}
#category input{border:1px solid var(--line);padding:12px;border-radius:10px;width:100%}
.danger,[role=alert]{color:var(--error-color,#c73838)}
[role=alert]:not(:empty){padding:12px}
@media(max-width:700px){dialog{margin:auto auto 0;max-width:100%;width:100%;border-radius:22px 22px 0 0;padding-bottom:calc(18px + env(safe-area-inset-bottom))}dialog:before{content:"";display:block;width:38px;height:4px;border-radius:4px;background:var(--line);margin:0 auto 18px}}
</style>
<header><button id="menu" aria-label="Меню"><ha-icon icon="mdi:menu"></ha-icon></button>
<div id="picker"><span></span><ha-icon icon="mdi:chevron-down"></ha-icon><select aria-label="Категория"></select></div>
<button id="more" aria-label="Действия с категорией"><ha-icon icon="mdi:dots-vertical"></ha-icon></button></header>
<main><div role="alert"></div><div class="card">
<form id="add"><input required maxlength="300" placeholder="Добавить элемент" aria-label="Добавить элемент"><button aria-label="Добавить"><ha-icon icon="mdi:plus"></ha-icon></button></form>
<section></section></div>
</main>
<dialog aria-labelledby="heading"><h2 id="heading"></h2><div role="alert"></div>
<form id="category" hidden><input required maxlength="60" placeholder="Название категории" aria-label="Название категории"><button class="primary">Создать</button></form>
<div id="actions"></div><button id="cancel">Отмена</button></dialog>`;
    this.drafts = new Map();
    this.requested = new URLSearchParams(location.search).get("category");

    this.$("select").onchange = (e) => this.select(e.target.value);
    this.$("#more").onclick = () => {
      const current = this.h.states[this.idSelected];
      if (!current) return;
      const { friendly_name: name, ha_to_do_category: key } =
        current.attributes;
      this.dialog(name);
      const actions = this.$("#actions");
      actions.innerHTML =
        '<button id="new"><ha-icon icon="mdi:plus"></ha-icon>Добавить категорию</button><button id="deleteCategory" class="danger">Удалить категорию</button>';
      this.$("#new").onclick = () => {
        this.dialog("Добавить категорию", true);
        this.$("#category input").focus();
      };
      this.$("#deleteCategory").onclick = () => {
        this.$("#heading").textContent = "Удалить «" + name + "»?";
        actions.innerHTML =
          '<p>Все активные и завершённые записи этой категории будут удалены.</p><button id="confirm" class="danger">Удалить</button>';
        this.$("#confirm").onclick = async (e) => {
          const b = e.currentTarget;
          b.disabled = true;
          try {
            await this.h.callService("ha_to_do", "delete_category", {
              category: key,
            });
            this.drafts.delete(current.entity_id);
            if (b.isConnected) this.$("dialog").close();
          } catch (err) {
            this.error(err.message);
            b.disabled = false;
          }
        };
      };
    };
    this.$("#menu").onclick = () =>
      this.dispatchEvent(
        new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }),
      );
    this.$("#cancel").onclick = () => this.$("dialog").close();
    this.$("dialog").onclick = (e) => {
      if (
        e.target.tagName === "DIALOG" &&
        e.clientY < e.target.getBoundingClientRect().top
      )
        e.target.close();
    };
    root.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.target,
        input = form.querySelector("input"),
        name = input.value.trim();
      if (!name || input.disabled) return;
      const destination = this.idSelected;
      input.disabled = true;
      try {
        if (form.id === "category") {
          this.pending = name;
          await this.h.callService("ha_to_do", "create_category", { name });
          this.$("#cancel").click();
        } else
          await this.h.callService("todo", "add_item", {
            entity_id: destination,
            item: name,
          });
        if (form.id === "category" || destination === this.idSelected)
          input.value = "";
        if (form.id === "add") this.drafts.delete(destination);
        this.error("");
      } catch (err) {
        this.pending = null;
        this.error(err.message);
      } finally {
        input.disabled = false;
      }
    });
    this.$("section").onclick = async (e) => {
      const target = e.target.closest("button,input");
      if (!target) return;
      const group = target.closest(".group")?.dataset.key;
      if (target.dataset.group) return this.groupMenu(group);
      const item = target.closest("article").dataset.uid;
      const chosen = this.chosen[group];
      if (chosen && target.tagName === "INPUT") {
        if (target.checked) chosen.add(item);
        else chosen.delete(item);
        this.renderItems();
        return;
      }
      const deleting = target.tagName === "BUTTON";
      if (deleting && !confirm("Удалить запись?")) return;
      target.disabled = true;
      try {
        await this.h.callService(
          "todo",
          deleting ? "remove_item" : "update_item",
          {
            entity_id: this.idSelected,
            item,
            ...(deleting
              ? {}
              : { status: target.checked ? "completed" : "needs_action" }),
          },
        );
        this.error("");
      } catch (err) {
        if (!deleting) target.checked = !target.checked;
        this.error(err.message);
      } finally {
        target.disabled = false;
      }
    };
  }
  dialog(title, creating = false) {
    this.$("#heading").textContent = title;
    this.$("#category").hidden = !creating;
    this.$("#actions").replaceChildren();
    this.$("#cancel").textContent = "Отмена";
    this.$("dialog [role=alert]").textContent = "";
    if (!this.$("dialog").open) this.$("dialog").showModal();
  }
  error(text) {
    this.$(
      this.$("dialog").open ? "dialog [role=alert]" : "main [role=alert]",
    ).textContent = text;
  }
  set hass(h) {
    this.h = h;
    this.lists = Object.values(h.states)
      .filter(
        (s) =>
          s.entity_id.startsWith("todo.") &&
          s.attributes.ha_to_do_category &&
          s.state !== "unavailable",
      )
      .sort(
        (a, b) =>
          Number(a.attributes.ha_to_do_category !== "tasks") -
          Number(b.attributes.ha_to_do_category !== "tasks"),
      );
    const pending = this.lists.find(
      (s) => s.attributes.friendly_name === this.pending,
    );
    if (pending) this.pending = null;
    const requested = this.lists.find(
      (s) => s.attributes.ha_to_do_category === this.requested,
    );
    if (requested) this.requested = null;
    const current =
      requested ||
      pending ||
      this.lists.find((s) => s.entity_id === this.idSelected) ||
      this.lists[0];
    this.$("#add").hidden = !current;
    if (!current) {
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.idSelected = this.token = null;
      this.$("section").replaceChildren();
      this.tabs();
      return;
    }
    if (this.idSelected !== current.entity_id) this.select(current.entity_id);
    else this.tabs();
  }
  tabs() {
    const s = this.h.states[this.idSelected];
    this.$("#picker span").textContent =
      s?.attributes.friendly_name || "Списки";
    this.$("#more").disabled = !s;
    const html = this.lists
      .map(
        (x) =>
          `<option value="${esc(x.entity_id)}">${esc(x.attributes.friendly_name)} · ${esc(x.state)}</option>`,
      )
      .join("");
    const select = this.$("select");
    if (html !== this.tabMarkup) {
      select.innerHTML = html;
      this.tabMarkup = html;
    }
    select.value = this.idSelected || "";
  }
  groupMenu(key) {
    const id = this.idSelected;
    const selected = this.chosen[key];
    const modal = this.$("dialog");
    this.dialog(key === "done" ? "Завершено" : "Активно");
    this.$("#actions").innerHTML = `
      <button data-all ${this.groupItems(key).length ? "" : "disabled"}>Выбрать все</button>
      ${selected ? "<button data-clear>Снять выделение</button>" : ""}
      <button data-delete class="danger" ${selected?.size ? "" : "disabled"}>Удалить выбранное${selected?.size ? " (" + selected.size + ")" : ""}</button>
      <button id="toggle">${this[key] ? "Развернуть" : "Свернуть"} раздел</button>`;
    const update = () => {
      this.renderItems();
      modal.close();
    };
    this.$("[data-all]").onclick = () => {
      this.chosen[key] = new Set(this.groupItems(key).map((item) => item.uid));
      this[key] = false;
      update();
    };
    if (selected)
      this.$("[data-clear]").onclick = () => {
        this.chosen[key] = null;
        update();
      };
    this.$("#toggle").onclick = () => {
      this[key] = !this[key];
      update();
    };
    this.$("[data-delete]").onclick = async (e) => {
      if (
        !selected?.size ||
        !confirm("Удалить выбранные записи (" + selected.size + ")?")
      )
        return;
      const button = e.currentTarget;
      button.disabled = true;
      try {
        await this.h.callService("todo", "remove_item", {
          entity_id: id,
          item: [...selected],
        });
        if (this.idSelected === id && this.chosen[key] === selected) {
          this.chosen[key] = null;
          this.renderItems();
        }
        if (button.isConnected) modal.close();
      } catch (err) {
        this.error(err.message);
        button.disabled = false;
      }
    };
  }
  groupItems(key) {
    return this.items.filter(
      (i) => (i.status === "completed") === (key === "done"),
    );
  }
  renderItems() {
    this.$("section").innerHTML = [
      ["active", "Активно"],
      ["done", "Завершено"],
    ]
      .map(([key, title]) => {
        const done = key === "done";
        const rows = this.groupItems(key);
        const ids = new Set(rows.map((i) => i.uid));
        const chosen = this.chosen[key];
        if (chosen)
          for (const uid of chosen) if (!ids.has(uid)) chosen.delete(uid);
        if (!rows.length) this.chosen[key] = null;
        return `<div class="group" data-key="${key}"><div class="row"><h2>${title}${chosen ? " · Выбрано " + chosen.size : this[key] ? " · " + rows.length : ""}</h2><button data-group="${key}" aria-label="Действия · ${title}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button></div>
        <div ${this[key] ? "hidden" : ""}>
        ${
          rows
            .map((i) => {
              const checked = chosen ? chosen.has(i.uid) : done;
              return `<article data-uid="${esc(i.uid)}" class="${done ? "done" : ""} ${chosen && checked ? "selected" : ""}"><label><input type="checkbox" ${checked ? "checked" : ""}><span>${esc(i.summary)}<small>${esc(i.due)} ${esc(i.description)}</small></span></label>${chosen ? "" : '<button aria-label="Удалить запись"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button>'}</article>`;
            })
            .join("") || "<p>Пока пусто</p>"
        }</div></div>`;
      })
      .join("");
  }
  async select(id) {
    if (this.$("[data-all]")) this.$("dialog").close();
    const input = this.$("#add input");
    if (this.idSelected) this.drafts.set(this.idSelected, input.value);
    input.value = this.drafts.get(id) || "";
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.idSelected = id;
    this.chosen = { active: null, done: null };
    this.active = this.done = false;
    const token = (this.token = Symbol());
    this.tabs();
    this.$("section").replaceChildren();
    try {
      const stop = await this.h.connection.subscribeMessage(
        ({ items }) => {
          if (this.token !== token) return;
          this.items = items || [];
          this.renderItems();
        },
        { type: "todo/item/subscribe", entity_id: id },
      );
      if (token !== this.token) stop();
      else this.unsubscribe = stop;
    } catch (e) {
      this.error(e.message);
    }
  }
  disconnectedCallback() {
    this.token = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.idSelected = null;
  }
  connectedCallback() {
    if (this.h && !this.idSelected) this.hass = this.h;
  }
}
if (!customElements.get("family-task-lists"))
  customElements.define("family-task-lists", TaskLists);
