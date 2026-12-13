import asyncio
from dataclasses import asdict, replace
from datetime import date
from uuid import uuid4

import voluptuous as vol
from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
)
from homeassistant.components.todo import TodoListEntityFeature as Feature
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store


async def async_setup_entry(hass, entry, async_add_entities):
    store = Store(hass, 1, "ha_to_do.categories")
    categories = await store.async_load() or {}
    lock = asyncio.Lock()
    defaults = {"shopping": "Покупки", "tasks": "Дела"}
    lists = []
    for key, title in (defaults | categories).items():
        item_store = Store(hass, 1, f"ha_to_do.{key}")
        rows = await item_store.async_load() or []
        for row in rows:
            row["status"] = TodoItemStatus(row["status"])
            if row.get("due"):
                row["due"] = date.fromisoformat(row["due"])
        lists.append(
            HomeList(key, title, item_store, [TodoItem(**row) for row in rows])
        )
    async_add_entities(lists)

    async def create(call):
        name = call.data["name"]
        async with lock:
            if any(
                v.casefold() == name.casefold()
                for v in (defaults | categories).values()
            ):
                raise HomeAssistantError("Такая категория уже есть")
            key = "group_" + uuid4().hex
            await store.async_save({**categories, key: name})
            categories[key] = name
            async_add_entities(
                [HomeList(key, name, Store(hass, 1, f"ha_to_do.{key}"), [])]
            )

    hass.services.async_register(
        "ha_to_do",
        "create_category",
        create,
        schema=vol.Schema(
            {vol.Required("name"): vol.All(str, str.strip, vol.Length(min=1, max=60))}
        ),
    )
    entry.async_on_unload(
        lambda: hass.services.async_remove("ha_to_do", "create_category")
    )


class HomeList(TodoListEntity):
    _attr_should_poll = False
    _attr_supported_features = (
        Feature.CREATE_TODO_ITEM
        | Feature.UPDATE_TODO_ITEM
        | Feature.DELETE_TODO_ITEM
        | Feature.SET_DESCRIPTION_ON_ITEM
        | Feature.SET_DUE_DATE_ON_ITEM
    )

    def __init__(self, key, title, store, items):
        self._attr_unique_id = f"ha_to_do_{key}"
        self.entity_id = f"todo.ha_{key}"
        self._attr_name = title
        self._attr_extra_state_attributes = {"ha_to_do_category": key}
        self._attr_todo_items = items
        self._store = store
        self._lock = asyncio.Lock()

    async def _change(self, transform):
        async with self._lock:
            items = transform(self.todo_items)
            rows = []
            for item in items:
                row = asdict(item)
                row.pop("completed", None)
                row["due"] = item.due.isoformat() if item.due else None
                rows.append(row)
            await self._store.async_save(rows)
            self._attr_todo_items = items
            self.async_write_ha_state()

    async def async_create_todo_item(self, item):
        new = replace(item, uid=uuid4().hex, status=TodoItemStatus.NEEDS_ACTION)
        await self._change(lambda items: [*items, new])

    async def async_update_todo_item(self, item):
        await self._change(
            lambda items: [item if i.uid == item.uid else i for i in items]
        )

    async def async_delete_todo_items(self, uids):
        await self._change(lambda items: [i for i in items if i.uid not in uids])
