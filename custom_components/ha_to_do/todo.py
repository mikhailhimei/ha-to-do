import asyncio
from dataclasses import asdict, replace
from datetime import date
from uuid import uuid4

from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
)
from homeassistant.components.todo import TodoListEntityFeature as Feature
from homeassistant.helpers.storage import Store


async def async_setup_entry(hass, entry, async_add_entities):
    lists = []
    for key, title in (("shopping", "Покупки"), ("tasks", "Дела")):
        store = Store(hass, 1, f"ha_to_do.{key}")
        rows = await store.async_load() or []
        for row in rows:
            row["status"] = TodoItemStatus(row["status"])
            if row.get("due"):
                row["due"] = date.fromisoformat(row["due"])
        lists.append(HomeList(key, title, store, [TodoItem(**row) for row in rows]))
    async_add_entities(lists)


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
