# live-sky

바깥 날씨를 따라가는 Claude Code 데스크톱 앱 배경이에요. 눈이 오면 **스노우**, 비가 오면 **레인**이 켜지고, 그 밖의 날씨에는 배경을 쉬어요.

*A backdrop for Claude Code in the desktop app that follows the weather outside: snow you can roll into a snowman, rain that fills a pool with a paper boat, and nothing at all on a dry day.*

![레인: 물 위의 종이배와 우산 (모의 실행 화면)](images/rain.png)

- **스노우**: 입력창 위로 눈이 쌓여요. 눈덩이를 굴려 눈사람을 만들 수 있어요.
- **레인**: 입력창 위에 물이 차올라요. 종이배를 집어 옮기고, 빈 곳을 누르고 있으면 우산이 펴져요. 편 우산은 배에 꽂았다 뺄 수 있어요.

## 설치 (Install)

터미널의 Claude Code 입력창에서:

```
/plugin install live-sky --marketplace HyungSang-creator/live-sky
```

셸에서:

```
claude plugin install live-sky --marketplace HyungSang-creator/live-sky
```

데스크톱 앱에서: 입력창 옆 **+** → **Plugins** → **Add marketplace**에 `HyungSang-creator/live-sky` → **Add plugin**

## 명령 (Commands)

| 명령 | 하는 일 |
|---|---|
| `/weather` | 실제 날씨를 따라가요 (기본). 다시 치면 꺼져요 |
| `/weather 부산` | 지역을 바꿔요. 처음에는 서울이에요 |
| `/snow` | 날씨와 상관없이 스노우. 다시 치면 꺼져요 |
| `/rain` | 날씨와 상관없이 레인. 다시 치면 꺼져요 |

`on`과 `off`를 붙여도 돼요. 예: `/weather on`은 끄지 않고 지금 날씨를 알려줘요.

## 알아둘 점 (Notes)

- 날씨는 10분에 한 번 [Open-Meteo](https://open-meteo.com/)에 물어봐요. 현재 위치는 읽지 않고, 정해둔 지역의 좌표나 입력한 지역 이름만 보내요.
- 비나 눈이 오지 않으면 배경을 띄우지 않으니 배경이 쓰는 GPU도 없어요.
- 배경이 멈추면 앱이 5분 동안 움직이는 배경을 쉬게 한 것일 수 있어요. 그 뒤 세션을 다시 열어보세요.

## 출처와 라이선스 (Credits)

- 날씨 데이터: [Weather data by Open-Meteo.com](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). 무료 서비스는 비상업용이에요.
- 스노우는 Claude의 눈 테마에서 영감을 받아 새로 만들었어요. Anthropic이 만들거나 보증하는 모드가 아니에요. *Unofficial; not made or endorsed by Anthropic.*
- 코드: [MIT](LICENSE)
