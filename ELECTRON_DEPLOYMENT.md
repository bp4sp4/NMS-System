# Electron 앱 배포 환경 설정 가이드

## 배포 환경에서 Electron 앱 설정

### 1. API URL 변경

배포 환경에서는 `http://localhost:3000`이 아니라 실제 프로덕션 URL을 사용해야 합니다.

#### 방법 1: 설정 화면에서 변경 (권장)

1. Electron 앱 실행
2. 설정 화면 열기
3. **API URL** 필드에 프로덕션 URL 입력:
   ```
   https://your-domain.com/api/notifications
   ```
4. **설정 저장** 클릭

#### 방법 2: 환경 변수로 설정

Electron 앱의 `main.js`에서 환경 변수를 읽도록 설정:

```javascript
// main.js
const API_URL = process.env.API_URL || 
                process.env.WEB_URL ? `${process.env.WEB_URL}/api/notifications` : 
                'http://localhost:3000/api/notifications';

// 설정 파일에서도 환경 변수 우선 사용
function loadConfig() {
  // ...
  const defaultConfig = {
    apiUrl: process.env.API_URL || 
            (process.env.WEB_URL ? `${process.env.WEB_URL}/api/notifications` : 
             'http://localhost:3000/api/notifications'),
    // ...
  };
  // ...
}
```

환경 변수 설정:
```bash
# macOS/Linux
export API_URL=https://your-domain.com/api/notifications
export WEB_URL=https://your-domain.com

# Windows
set API_URL=https://your-domain.com/api/notifications
set WEB_URL=https://your-domain.com
```

#### 방법 3: 설정 파일 직접 수정

설정 파일 위치:
- **macOS**: `~/Library/Application Support/Alert Electron/config.json`
- **Windows**: `%APPDATA%\Alert Electron\config.json`
- **Linux**: `~/.config/Alert Electron/config.json`

설정 파일 내용:
```json
{
  "apiUrl": "https://your-domain.com/api/notifications",
  "email": "user@example.com",
  "userId": "",
  "pollingInterval": 30000,
  "types": "all",
  "enabled": true
}
```

### 2. Next.js 프로덕션 환경 설정

#### CORS 설정 확인

`next.config.ts`에서 CORS 헤더가 제대로 설정되어 있는지 확인:

```typescript
async headers() {
  return [
    {
      source: '/api/notifications',
      headers: [
        { key: 'Access-Control-Allow-Origin', value: '*' },
        { key: 'Access-Control-Allow-Methods', value: 'GET, OPTIONS' },
        { key: 'Access-Control-Allow-Headers', value: 'Content-Type' },
      ],
    },
  ];
}
```

#### 환경 변수 설정

`.env.production` 파일 생성:
```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

### 3. Electron 앱 빌드 및 배포

#### 빌드

```bash
# macOS
npm run build:mac

# Windows
npm run build:win

# Linux
npm run build:linux
```

#### 배포 패키지

빌드된 파일 위치:
- **macOS**: `dist/Alert Electron.app`
- **Windows**: `dist/Alert Electron Setup.exe`
- **Linux**: `dist/Alert Electron.AppImage`

### 4. 사용자 가이드

사용자에게 다음을 안내하세요:

1. **Electron 앱 설치**
   - 다운로드한 설치 파일 실행
   - 앱 설치

2. **설정 입력**
   - 앱 실행 후 설정 화면 열기
   - **이메일** 입력 (필수)
   - **API URL** 입력:
     ```
     https://your-domain.com/api/notifications
     ```
   - **설정 저장** 클릭

3. **테스트**
   - **API 연결 테스트** 버튼 클릭
   - 연결 성공 메시지 확인
   - **테스트 알림** 버튼 클릭
   - 시스템 알림이 표시되는지 확인

### 5. 문제 해결

#### API 연결 실패

1. **프로덕션 URL 확인**
   ```bash
   curl https://your-domain.com/api/notifications?email=test@example.com
   ```

2. **CORS 오류 확인**
   - 브라우저 개발자 도구에서 Network 탭 확인
   - CORS 관련 오류 메시지 확인

3. **방화벽 확인**
   - 프로덕션 서버의 방화벽 설정 확인
   - 포트 443 (HTTPS)이 열려있는지 확인

#### 알림이 표시되지 않음

1. **시스템 알림 권한 확인**
   - macOS: 시스템 설정 > 알림 > Alert Electron
   - Windows: 설정 > 시스템 > 알림 및 작업

2. **Electron 앱 로그 확인**
   - 앱 콘솔에서 에러 메시지 확인
   - `알림 조회 완료` 로그 확인

3. **설정 확인**
   - 이메일이 올바르게 입력되었는지 확인
   - API URL이 올바른지 확인
   - 알림 활성화 토글이 켜져있는지 확인

### 6. 자동 업데이트 (선택사항)

Electron 앱에 자동 업데이트 기능을 추가하려면:

1. **electron-updater** 설치
   ```bash
   npm install electron-updater
   ```

2. **업데이트 서버 설정**
   - GitHub Releases
   - 자체 업데이트 서버

3. **업데이트 체크 로직 추가**
   ```javascript
   const { autoUpdater } = require('electron-updater');
   
   app.whenReady().then(() => {
     autoUpdater.checkForUpdatesAndNotify();
   });
   ```

### 7. 체크리스트

배포 전 확인 사항:

- [ ] 프로덕션 API URL이 올바른지 확인
- [ ] CORS 헤더가 설정되어 있는지 확인
- [ ] Next.js 프로덕션 빌드가 완료되었는지 확인
- [ ] Electron 앱이 프로덕션 API URL로 연결되는지 테스트
- [ ] 알림이 정상적으로 표시되는지 테스트
- [ ] 사용자 가이드 문서 작성
- [ ] 설치 파일 배포 준비

