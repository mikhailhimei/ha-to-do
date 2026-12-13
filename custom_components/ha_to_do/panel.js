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
:host{display:block;height:100%;overflow:auto;background:var(--primary-background-color);color:var(--primary-text-color);font:16px/1.45 system-ui}
main{max-width:760px;margin:auto;padding:20px 16px 100px}
header,form,nav,article{display:flex;align-items:center;gap:10px}
button,input{color:inherit;background:var(--card-background-color);font:inherit;border:none;border-radius:16px;padding:12px;min-width:0}
button{cursor:pointer;flex:none}button:hover{filter:brightness(.93)}
h1{font:600 28px Georgia}h2{font-size:20px;overflow-wrap:anywhere;margin:28px 0 12px}
nav{flex-wrap:wrap;margin:14px 0}nav button{max-width:100%;overflow-wrap:anywhere}
input{flex:1;border:1px solid var(--divider-color)}
.active,form button{background:#285a43;color:white}
article{padding:10px 0;border-bottom:1px solid var(--divider-color)}
article button,header button{background:none}article span{flex:1;overflow-wrap:anywhere}
.done span{text-decoration:line-through;opacity:.65}
input[type=checkbox]{flex:none;width:22px;height:22px;accent-color:#285a43}
p,small{color:var(--secondary-text-color)}small{display:block}
[hidden]{display:none}
</style><main><header><button id="menu" aria-label="Меню"><ha-icon icon="mdi:menu"></ha-icon></button><h1>Покупки и дела</h1></header>
<nav></nav><button id="new">＋ Категория</button>
<form id="category" hidden><input required maxlength="60" placeholder="Название категории"><button>Создать</button><button type="button" id="cancel" aria-label="Отмена">×</button></form>
<h2></h2><form id="add"><input required maxlength="300" placeholder="Новое дело"><button>Добавить</button></form><div role="alert"></div><section></section></main>`;
    this.$("#menu").onclick = () =>
      this.dispatchEvent(
        new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }),
      );
    this.$("#new").onclick = () => {
      this.$("#new").hidden = true;
      this.$("#category").hidden = false;
      this.$("#category input").focus();
    };
    this.$("#cancel").onclick = () => {
      this.$("#category").hidden = true;
      this.$("#new").hidden = false;
    };
    root.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.target,
        input = form.querySelector("input"),
        name = input.value.trim();
      if (!name || input.disabled) return;
      input.disabled = true;
      try {
        if (form.id === "category") {
          this.pending = name;
          await this.h.callService("ha_to_do", "create_category", { name });
          this.$("#cancel").click();
        } else
          await this.h.callService("todo", "add_item", {
            entity_id: this.idSelected,
            item: name,
          });
        input.value = "";
        this.error("");
      } catch (err) {
        this.pending = null;
        this.error(err.message);
      } finally {
        input.disabled = false;
      }
    });
    this.$("nav").onclick = (e) => {
      const b = e.target.closest("button");
      if (b) this.select(b.dataset.id);
    };
    this.$("section").onclick = async (e) => {
      const target = e.target.closest("button,input");
      if (!target) return;
      const item = target.closest("article").dataset.uid;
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
  error(text) {
    this.$("[role=alert]").textContent = text;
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
    const current =
      pending ||
      this.lists.find((s) => s.entity_id === this.idSelected) ||
      this.lists[0];
    this.$("#add").hidden = !current;
    if (current && this.idSelected !== current.entity_id)
      this.select(current.entity_id);
    else this.tabs();
  }
  tabs() {
    const html = this.lists
      .map(
        (s) =>
          `<button class="${this.idSelected === s.entity_id ? "active" : ""}" data-id="${esc(s.entity_id)}">${esc(s.attributes.friendly_name)} · ${esc(s.state)}</button>`,
      )
      .join("");
    if (html !== this.tabMarkup) {
      this.tabMarkup = html;
      this.$("nav").innerHTML = html;
    }
  }
  async select(id) {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.idSelected = id;
    const token = (this.token = Symbol());
    this.tabs();
    this.$("h2").textContent = this.h.states[id].attributes.friendly_name;
    this.$("#add input").placeholder =
      this.h.states[id].attributes.ha_to_do_category === "shopping"
        ? "Новый продукт"
        : "Новое дело";
    this.$("section").replaceChildren();
    try {
      const stop = await this.h.connection.subscribeMessage(
        ({ items }) => {
          if (this.token !== token) return;
          this.$("section").innerHTML =
            (items || [])
              .sort(
                (a, b) =>
                  Number(a.status === "completed") -
                  Number(b.status === "completed"),
              )
              .map((i) => {
                const done = i.status === "completed";
                return `<article data-uid="${esc(i.uid)}" class="${done ? "done" : ""}"><input type="checkbox" aria-label="Выполнено" ${done ? "checked" : ""}><span>${esc(i.summary)}<small>${esc(i.due)} ${esc(i.description)}</small></span><button aria-label="Удалить"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button></article>`;
              })
              .join("") || "<p>В списке пока пусто</p>";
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
