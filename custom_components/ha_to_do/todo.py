import asyncio
from dataclasses import asdict, replace
from datetime import date
from uuid import uuid4

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_CONTROL
from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
)
from homeassistant.components.todo import TodoListEntityFeature as Feature
from homeassistant.core import SupportsResponse
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store


async def async_setup_entry(hass, entry, async_add_entities):
    store = Store(hass, 1, "ha_to_do.categories")
    saved = await store.async_load() or {}
    lock = asyncio.Lock()
    defaults = {"shopping": "Покупки", "tasks": "Дела"}
    # Older versions stored only user-created groups, with two implicit lists.
    categories = saved["lists"] if "lists" in saved else defaults | saved
    lists = {}
    for key, title in categories.items():
        item_store = Store(hass, 1, f"ha_to_do.{key}")
        rows = await item_store.async_load() or []
        for row in rows:
            row["status"] = TodoItemStatus(row["status"])
            if row.get("due"):
                row["due"] = date.fromisoformat(row["due"])
        lists[key] = HomeList(key, title, item_store, [TodoItem(**row) for row in rows])
    async_add_entities(list(lists.values()))

    async def create(call):
        name = call.data["name"]
        ingredients = call.data.get("items", [])
        async with lock:
            names = {v.casefold() for v in categories.values()}
            if not ingredients and name.casefold() in names:
                raise HomeAssistantError("Такая категория уже есть")
            title = name
            index = 2
            while title.casefold() in names:
                title = f"{name} ({index})"
                index += 1
            key = "group_" + uuid4().hex
            item_store = Store(hass, 1, f"ha_to_do.{key}")
            items = []
            if ingredients:
                items = [
                    TodoItem(
                        uid=uuid4().hex,
                        summary=item,
                        status=TodoItemStatus.NEEDS_ACTION,
                    )
                    for item in ingredients
                ]
                await item_store.async_save([asdict(item) for item in items])
            entity = HomeList(key, title, item_store, items)
            try:
                await store.async_save({"lists": {**categories, key: title}})
            except Exception:
                if ingredients:
                    await item_store.async_remove()
                raise
            categories[key] = title
            lists[key] = entity
            async_add_entities([entity])
            if ingredients:
                return {"category": key, "name": title}
            return None

    hass.services.async_register(
        "ha_to_do",
        "create_recipe_list",
        create,
        schema=vol.Schema(
            {
                vol.Required("name"): vol.All(
                    str, str.strip, vol.Length(min=1, max=120)
                ),
                vol.Required("items"): vol.All(
                    [vol.All(str, str.strip, vol.Length(min=1, max=20000))],
                    vol.Length(min=1, max=500),
                ),
            }
        ),
        supports_response=SupportsResponse.ONLY,
    )
    entry.async_on_unload(
        lambda: hass.services.async_remove("ha_to_do", "create_recipe_list")
    )

    async def delete_category(call):
        key = call.data["category"]
        async with lock:
            if key not in categories:
                raise HomeAssistantError("Категория уже удалена")
            entity = lists[key]
            if call.context.user_id:
                user = await hass.auth.async_get_user(call.context.user_id)
                if not user or not user.permissions.check_entity(
                    entity.entity_id, POLICY_CONTROL
                ):
                    raise Unauthorized()
            async with entity.change_lock:
                remaining = {k: v for k, v in categories.items() if k != key}
                fallback = not remaining
                if fallback:
                    new_key = "group_" + uuid4().hex
                    remaining[new_key] = "По умолчанию"
                await store.async_save({"lists": remaining})
                entity.deleted = True
                del categories[key], lists[key]
                if fallback:
                    categories.update(remaining)
                    lists[new_key] = HomeList(
                        new_key,
                        remaining[new_key],
                        Store(hass, 1, f"ha_to_do.{new_key}"),
                        [],
                    )
                    async_add_entities([lists[new_key]])
                registry = er.async_get(hass)
                entity_id = registry.async_get_entity_id(
                    "todo", "ha_to_do", entity.unique_id
                )
                if entity_id:
                    registry.async_remove(entity_id)
                elif entity.hass:
                    await entity.async_remove(force_remove=True)
                await entity.item_store.async_remove()

    hass.services.async_register(
        "ha_to_do",
        "delete_category",
        delete_category,
        schema=vol.Schema({vol.Required("category"): str}),
    )
    entry.async_on_unload(
        lambda: hass.services.async_remove("ha_to_do", "delete_category")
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
        self.item_store = store
        self.deleted = False
        self.change_lock = asyncio.Lock()

    async def _change(self, transform):
        async with self.change_lock:
            if self.deleted:
                raise HomeAssistantError("Категория удалена")
            items = transform(self.todo_items)
            rows = []
            for item in items:
                row = asdict(item)
                row.pop("completed", None)
                row["due"] = item.due.isoformat() if item.due else None
                rows.append(row)
            await self.item_store.async_save(rows)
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
