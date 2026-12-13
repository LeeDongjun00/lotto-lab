<!-- s-mile:app-icon v1 -->
<img src="./smile-app-icon.png" alt="앱 아이콘" width="72" height="72" />

# 행운 연구소 🍀 Android

로또 분석을 취미로 즐기는 사람을 위한 안드로이드 앱입니다. 추첨 화면과 실제 당첨 데이터를 APK에 포함하므로 PC 서버나 인터넷 연결 없이 실행됩니다. Java Activity와 Android WebView로 구성한 하이브리드 앱이며 Android 8.0 이상을 지원합니다. 기기의 Android System WebView는 최신 버전을 권장합니다.

## 설치

설치 파일은 `dist/LuckyLab-0.5.26.apk`입니다. 휴대폰으로 APK를 옮겨 열거나 USB 디버깅으로 연결한 기기를 명시하여 설치합니다.

```powershell
adb -s <휴대폰-시리얼> install -r dist/LuckyLab-0.5.26.apk
adb -s <휴대폰-시리얼> shell am start -n com.luckylab.app/.MainActivity
```

기존 앱을 삭제하지 않고 같은 서명의 APK를 덮어 설치하면 기록을 유지할 수 있습니다. 앱 삭제 또는 앱 데이터 초기화 시 기록이 사라집니다. PC 브라우저의 기록은 휴대폰과 별개입니다.

## 기능

- 유리 추첨기와 컬러 공 애니메이션, 여섯 번호 순차 공개, 선택형 효과음과 기기 설정을 따르는 햅틱
- 동일 확률 무작위 / 다빈도 가중 / 저빈도 가중 방식
- 1~6개 중 뽑을 공 개수 선택, 기본 6개
- 직접 고르기: 섞인 45개 공이 정렬된 뒤 터치한 공만 뒤집어 번호 공개, 목표 개수에 도달하면 선택 종료
- 조합 저장·삭제, 안드로이드 클립보드로 번호 복사
- 1개·3개 등 원하는 개수로 뽑은 결과와 직접 고른 결과도 저장·복사 가능
- 선명한 색상·광택·흰 번호판을 사용한 당구공 스타일의 번호공
- 앱 상단의 작은 ‘한결같은 행운의 번호’ 배너, 여섯 번호 등록·수정·해제와 기기 내 보관
- 전국 명소의 대한민국 한정 OpenFreeMap 도로 지도, 표시 방식 비교(분포·상위 명소·묶음·전체 점), 주소 팝업 및 네이버지도 검색
- 인터넷 연결이 없을 때 구·군 및 읍·면·동 경계로 만든 간략 지도 제공
- 로또·연금복권·스피또 당첨 판매점을 전체 또는 1개월~3년 기간별로 조회
- 로또 1~1,253회 당첨번호 검색과 스크린샷 인식으로 당첨번호 추가 (기기 내 OCR)
- 역대 기록은 회차·날짜 아래 번호공을 표시하는 카드 목록으로 제공
- 전체 / 최근 100·30·10회 출현 통계와 정렬
- 회차·추첨일·본 번호·보너스 입력 검증과 통계 즉시 반영
- 안드로이드 뒤로가기, 상태 표시줄·화면 잘림·키보드 여백 처리

기록은 앱 내부 WebView의 localStorage에 보관합니다. 도로 타일과 지도 글꼴은 인터넷으로 불러옵니다. 외부 출처 링크를 누르면 설치된 브라우저로 연결합니다.

## 데이터

전국 명소는 262~1253회 오프라인 판매점 10,655곳을 수록한 스냅샷입니다. 1등과 2등을 별도로 집계하며 동률이면 다른 등수의 건수, 상호명 순으로 정렬합니다. 판매점 자료는 동행복권 기록을 집계한 [lottodraw.kr](https://www.lottodraw.kr/store-map.html)에서 가져왔습니다. 지도는 [geoBoundaries](https://www.geoboundaries.org/)에서 배포한 Natural Earth 대한민국 시도 경계를 사용합니다.

도로 지도 표시 범위는 [통계청 SGIS](https://sgis.kostat.go.kr/) 경계를 가공한 [vuski/admdongkor](https://github.com/vuski/admdongkor) 자료를 합쳐 생성했습니다. 범위 데이터는 `data/korea-map-extent.json`에 포함합니다.

[JunKwon91/lotto-data](https://github.com/JunKwon91/lotto-data)의 공개 데이터에서 당첨번호만 추출한 스냅샷입니다. 2002-12-07(1회)부터 2026-11-14(1,250회)까지 총 1,250회이며 이후 회차는 직접 추가합니다. 자동 수집은 아직 없습니다. 보너스 번호는 출현 빈도에서 제외합니다. 실제 결과는 [동행복권](https://www.dhlottery.co.kr/lt645/winNumber)에서 확인할 수 있습니다. 라이선스는 `data/LICENSE.txt`에 보관합니다.

가중 추첨은 취미를 위한 선택 방식이며 당첨 확률을 높이지 않습니다. 동일 확률 모드는 Web Crypto와 편향 제거를 사용해 중복 없는 6개 번호를 추출합니다.

## APK 빌드

Node.js 20 이상, PowerShell 7, JDK 17 이상, Android SDK Platform 35 이상 및 Build Tools가 필요합니다. 기존 로컬 Android SDK 도구를 사용하며 별도 Gradle 의존성은 없습니다.

```powershell
npm run android:build
```

현재 PC의 빌드 경로는 Git 추적 대상에서 제외한 `android/build.local.json`에 설정합니다. 다른 PC에서는 파일을 새로 설정하거나 아래처럼 명시합니다.

```powershell
pwsh -NoProfile -File android/build.ps1 -SdkRoot C:/Android/Sdk -PlatformDirectory C:/Android/Sdk/platforms/android-35 -JavaHome C:/Java/jdk-17
```

빌드 시 웹 화면·코드·데이터를 `android/app/src/main/assets/www`에 복사하고 외부 Google Fonts 호출을 제거합니다. Java 코드를 DEX로 컴파일한 뒤 SDK 도구로 패키징·정렬·서명·검증합니다. Windows 파일 경로가 APK 내부에 섞이지 않았는지도 검사합니다.

첫 빌드 시 `android/keys/luckylab-debug.keystore`에 개발용 서명키를 생성합니다. 지인에게 전달하는 초기 테스트 APK용 키이며 앱 스토어 배포용으로는 별도 릴리스 서명을 구성해야 합니다. 후속 APK로 기록을 유지하려면 같은 키를 보관해야 합니다.

## 검증

```powershell
npm run check
npm test
```

별도 안드로이드 instrumentation 테스트는 에뮬레이터에서만 실행합니다. 테스트 APK는 배포 APK와 분리되며 테스트용 저장 기록을 생성하고 정리합니다.

```powershell
pwsh -NoProfile -File android/test.ps1 -Serial emulator-5560 -SdkRoot C:/Android/Sdk -PlatformDirectory C:/Android/Sdk/platforms/android-35 -JavaHome C:/Java/jdk-17
```

오프라인 실행, 추첨 중복 방지, 저장·재실행 유지, 실제 클립보드 복사, 회차 검색, 기간별 통계, 중복 입력 차단, 회차 추가와 재실행 유지, 네이티브 뒤로가기를 검사합니다. 고정 번호의 중복 차단·등록·수정·해제·재실행 유지와 추첨 중 수정도 검사하며, 역대 기록은 화면 너비 320·360·390·412에서 가로 넘침이 없는지 확인합니다.

추가로 1개만 자동 추첨, 45개 숨겨진 공의 중복 없는 배치, 터치 시 한 번만 공개, 목표 개수에서 선택 종료, 직접 고른 결과 저장과 1·3·6개 기록의 재실행 유지, 직접 고르기에서 뒤로가기를 통한 설정 복귀를 검사합니다.

웹 화면을 PC에서 개발할 때만 `npm run dev`로 http://127.0.0.1:5173 에서 미리 볼 수 있습니다. 휴대폰 앱 실행에는 필요하지 않습니다.
