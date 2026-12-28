# live-sky

A backdrop for Claude Code in the desktop app that follows the weather outside. It snows when it's snowing, rains when it's raining, and stays out of the way the rest of the time.

![Snow: rolling three balls into a snowman, which then watches the pointer](images/snow.gif)

![Rain: opening an umbrella, leaving it standing in the paper boat, and moving the boat](images/rain.gif)

*Simulated: drawn with the mod's own code, with a plain box in place of the message box.*

- **Snow** piles up on the message box. Roll it into balls and stack them into a snowman. It watches your pointer.
- **Rain** fills a pool on the message box. Pick up the paper boat, or press and hold anywhere above the water to open an umbrella. Let go of the umbrella over the boat to leave it standing there, and drag it off to take it back.
- **Simple** versions of both just fall, with nothing to play with: lighter, and quieter to work next to.

## Install

At the prompt of a terminal session:

```
/plugin install live-sky --marketplace HyungSang-creator/live-sky
```

From a shell:

```
claude plugin install live-sky --marketplace HyungSang-creator/live-sky
```

In the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `HyungSang-creator/live-sky`, then **Add plugin**.

## First steps

1. **Set your city.** It starts with Seoul: type `/weather London`, or wherever you are.
2. **Nothing on screen?** That's normal when it isn't raining or snowing. Type `/snow` or `/rain` to see one right away.
3. **Prefer it calm?** Type `/weather-simple`.

## Commands

| Command | What it does |
|---|---|
| `/weather` | Follow the real weather (the default). Again to turn it off |
| `/weather London` | Set your city |
| `/weather on` | Say what the weather is now, without turning anything off |
| `/snow` | Snow, whatever the weather. Again to turn it off |
| `/rain` | Rain, whatever the weather. Again to turn it off |
| `/weather-simple` | Follow the real weather with the simple versions. Takes a city too |
| `/snow-simple` | Just falling snow |
| `/rain-simple` | Just falling rain |

Your choice carries over to sessions you open later.

## Good to know

- It asks [Open-Meteo](https://open-meteo.com/) for the weather every 10 minutes. It never reads your location: it sends only the city name you type and that city's coordinates.
- When it isn't raining or snowing there is no backdrop, so the backdrop uses no GPU.
- If the backdrop freezes, the app may have paused moving backdrops for about five minutes. Reopen the session after that.

## Credits

- [Weather data by Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its free service is for non-commercial use.
- The snow is inspired by Claude's own snow theme and was made from scratch. This is an unofficial mod, not made or endorsed by Anthropic.
- Code: [MIT](LICENSE)
