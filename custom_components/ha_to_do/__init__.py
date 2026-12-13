from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform


async def async_setup(hass, config):
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(
                "/ha_to_do/panel.js", str(Path(__file__).with_name("panel.js")), False
            )
        ]
    )
    return True


async def async_setup_entry(hass, entry):
    await hass.config_entries.async_forward_entry_setups(entry, [Platform.TODO])
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path="ha-to-do",
        webcomponent_name="family-task-lists",
        sidebar_title="Покупки и дела",
        sidebar_icon="mdi:checkbox-marked-circle-outline",
        module_url="/ha_to_do/panel.js?v=1.2.0",
        embed_iframe=False,
    )
    return True


async def async_unload_entry(hass, entry):
    if not await hass.config_entries.async_unload_platforms(entry, [Platform.TODO]):
        return False
    frontend.async_remove_panel(hass, "ha-to-do")
    return True
