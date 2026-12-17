# PoorTextEditor 구현 지시서

## 구현 목적

기존 React·TypeScript 프로젝트에서 사용자가 여러 MiCtx를 보면서 필요한 항목만 독립적으로 편집할 수 있게 한다. 한글 작성과 자동 서식, 실행 취소 중에도 다른 항목의 초안이 유지되어야 한다. 아래 1차 범위를 실제 저장소에 구현하고 검증하라. 설계 설명만 작성하고 끝내지 않는다.

**페이지 구조**  DB에서 조회한 `MiCtx[]`를 기존 `MInformStore`에 hydrate한다. 목록 전체는 View로 시작한다. 수정한 항목만 PoorTextEditor를 열고, 적용할 때 해당 항목의 메시지만 교체한다. A를 적용해도 B의 편집 상태와 초안은 유지된다.

### 작업 시작 전

- 저장소 지침과 패키지 스크립트를 확인한다. MiCtx 정의, CodeMessage.data의 모든 생산자와 소비자, 기존 MInformStore의 hydrate 및 갱신 액션, 조회 페이지와 View, 자동 서식 규칙, DB 스키마와 테스트를 추적한다.
- 기존 명명법과 UI 컴포넌트, 상태 관리 방식을 따른다. 아래 타입은 필요한 부분만 발췌한 예시다. 기존 Store나 도메인 타입을 중복 생성하지 않는다.
- 1차 범위에 편집기와 목록 연결, 중첩 배열 변환, 한글 IME, 토큰과 서식, Undo/Redo, 적용과 취소, 테스트를 포함한다. 문단 가상화는 후속 작업이다. 운영 DB 변경, 배포, 원격 push는 수행하지 않는다.

### 외부 사용 계약

```tsx
interface PoorTextEditorProps {
  initialData: string[][]
  onApply: (data: string[][]) => void
  onCancel: () => void
}

// MiCtxItem의 편집 분기
<PoorTextEditor
  initialData={ctx.CodeMessage.data}
  onApply={handleApply}
  onCancel={handleCancel}
/>
```

MiCtxItem이 수정 모드를 관리한다. PoorTextEditor 내부에 EditorProvider를 두고 세션마다 한 번만 초기화한다. 에디터 패키지는 MiCtx, MInformStore, DB를 import하지 않는다. 아래 예시의 mergeMessage는 호스트 측에 둔다. 적용은 최신 Store에서 해당 키만 갱신한 뒤 View로 돌아간다. 갱신이 거절되면 초안을 유지한다.

## 1. 확정한 데이터 계약

기존 `CodeMessage.data`의 `string[]`을 `string[][]`로 변경한다. 바깥 배열은 문단, 안쪽 배열은 단어다. 아래는 관련 필드만 발췌한 타입이다.

```typescript
interface CodeMessage {
  id: number
  data: string[][]
}
```

Enter는 문단을 나누고 Space와 Enter는 직전 단어의 토큰과 자동 서식을 확정한다. 빈 문단은 `[]`, 빈 문서는 `[[]]`로 표현한다.

**채택한 형식은 string[][]다.** 실제 DB와 ORM에서 길이가 다른 행과 빈 배열을 왕복할 수 있는지 확인한다. 필요하면 JSON 필드나 순서가 있는 문단 테이블로 저장하고 API에서 중첩 배열로 변환한다.

**저장할 메시지 본문은 `data: string[][]` 하나로 확정한다.** 편집 중에는 연속 공백과 탭을 유지한다. 적용하면 앞뒤 공백은 제거하고 공백과 탭으로 구분된 단어만 저장한다. 빈 줄은 유지한다. View와 재편집 시에는 단어를 공백 하나로 연결한다.

## 2. 입력과 토큰 생성

먼저 한 문단에서 입력과 되돌리기를 검증한다. 문단은 Enter로 구분하며 화면 너비에 따라 자동으로 꺾이는 줄은 같은 문단에 속한다. 토큰은 원문을 참조하는 범위로 표현한다. 공백과 빈 문단을 보존하면 토큰을 다시 계산해도 사용자가 입력한 서식과 간격을 복원할 수 있다.

아래에서 ¦는 커서, ␠는 공백, ↵는 문단 경계다. 예시의 토큰은 자동 서식 판정을 마친 단어이며 커서 뒤의 미완성 문자열은 원문에 남는다.

| 입력 전 | 동작 | 입력 후 | 토큰과 서식 처리 |
|---|---|---|---|
| 보고¦ | Space | 보고␠¦ | ‘보고’ 하나를 확정하고 공백은 범위에서 제외 |
| 보고␠¦ | Space | 보고␠␠¦ | 기존 토큰 유지, 빈 단어 생성 안 함 |
| 오늘␠보고¦ | Enter | 오늘␠보고↵¦ | ‘보고’를 확정하고 새 문단 첫 위치로 이동 |
| 보고¦서 | Enter | 보고↵¦서 | 왼쪽 ‘보고’를 확정하고 오른쪽 ‘서’와 해당 서식을 새 문단에 이전 |
| ¦ | Enter | ↵¦ | 빈 문단 두 개 유지, 단어 토큰은 0개 |

### 이벤트 처리 순서

1. 브라우저 입력을 텍스트 삽입, 문단 분할, 범위 삭제 등의 명령으로 변환한다. 키 이벤트와 beforeinput에서 같은 명령을 두 번 실행하지 않는다. 직접 처리할 수 없는 입력은 변경된 DOM과 모델을 한 번만 동기화한다.

2. 한글 조합 중에는 활성 입력 영역을 유지하고 자동 서식과 문단 분할을 보류한다. 조합 확정에 소비된 Enter는 줄바꿈으로 재생하지 않는다. 조합 뒤 실제로 삽입된 구분자는 한 번만 반영한다.

3. 선택 범위가 있으면 먼저 치환한다. Space는 원문에 공백을 넣고 Enter는 문단을 나눈다. 붙여넣기는 줄바꿈을 정규화한 뒤 같은 규칙으로 일괄 처리한다.

4. 첫 구현에서는 변경된 문단만 다시 분석한다. Space와 Enter에서 직전 단어의 자동 서식을 확정한다. 탭은 적용 시 단어를 구분하며 자체적으로 자동 서식을 발동하지 않는다. 단어를 합치거나 수정하면 해당 범위를 다시 판정한다.

5. Undo에는 문단과 선택 상태를 기록한다. 복원한 텍스트에서 토큰과 자동 서식을 다시 계산한다. 예를 들어 ‘보고’가 강조 대상이면 강조 범위는 [0, 2)이며 뒤 공백은 제외한다.

## 3. MInformStore와 항목별 편집 세션

**페이지는 적용된 데이터만 공유하고, 편집 중인 데이터는 각 항목이 소유한다.** 기존 MInformStore를 그대로 쓴다. 목록은 안정적인 키의 순서만 구독하고 각 MiCtxItem은 자기 키에 해당하는 MiCtx만 구독한다. 아래 키와 액션 이름은 예시다.

| 컴포넌트 | 소유하거나 구독하는 값 | 동작 |
|---|---|---|
| MInformPage | DB 조회 결과와 페이지 식별자 | 최초 조회 성공 시 hydrate를 한 번 수행하고 준비된 목록을 표시 |
| MiCtxList | 항목 키 순서 | 모든 키에 대해 MiCtxItem 렌더링 |
| MiCtxItem | 해당 MiCtx와 로컬 편집 여부 | 기본 View, 수정 시 해당 항목에만 EditorProvider 마운트 |
| MiCtxView | 적용된 CodeMessage | 단어를 공백 하나로 연결한 문단과 자동 서식을 읽기 전용으로 표시 |
| EditorProvider | 시작 시점 스냅샷, 초안, 선택, 조합, Undo/Redo 이력 | 같은 항목의 Toolbar와 PoorTextEditor에만 공유 |
| 적용 처리기 | 항목 키와 완성된 편집 결과 | 최신 Store의 해당 메시지만 갱신한 뒤 View 복귀 |

- **수정**  클릭 시점의 해당 메시지로 독립된 초안을 한 번 만든다. 배열을 직접 수정하지 않는다. 재렌더나 다른 항목의 적용으로 초안을 다시 만들지 않는다.

- **적용과 취소**  적용 시 마지막 미확정 단어까지 수집해 해당 항목만 한 번 갱신한다. 조합 중에는 확정 후 처리한다. 취소 시 해당 Provider만 해제한다. 두 경우 모두 다른 항목의 커서와 Undo/Redo 이력은 유지된다.

- **재조회**  부모가 렌더링될 때마다 hydrate하지 않는다. 동일 항목이 외부에서 바뀌면 적용 전에 시작 버전과 비교하고 충돌 시 초안을 유지한다. 다른 항목의 변경은 충돌로 보지 않는다.

## 4. TypeScript 인터페이스 제안

**권장 구조는 `Paragraph[]`를 편집하고 토큰은 필요할 때 계산하는 방식이다.** 문단 ID는 편집 중 유지한다. 선택은 문단 ID와 문자 오프셋으로 표현한다. 토큰은 일시적인 범위이므로 별도 ID를 발급하지 않는다. `MiKey`에는 실제 목록에서 고유한 키를 사용한다.

```typescript
interface MiCtx {
  CodeMessage: CodeMessage
}

type MiKey = string | number

interface MInformActions {
  hydrate(items: MiCtx[]): void
  applyMessage(key: MiKey, data: string[][]): void
}

interface Token {
  from: number
  to: number
  mark?: string
}

interface Paragraph {
  id: string
  text: string
}

interface Point {
  paragraphId: string
  offset: number
}

interface EditorSelection {
  anchor: Point
  focus: Point
}

type Command =
  | { type: "insert", text: string }
  | { type: "split" }
  | { type: "deleteBackward" }
  | { type: "select", range: EditorSelection }
  | { type: "undo" | "redo" }

interface EditorStore {
  getOrder(): readonly string[]
  getParagraph(id: string): Paragraph | undefined
  getSelection(): EditorSelection
  subscribe(key: string, notify: () => void): () => void
  dispatch(command: Command): void
}
```

### Undo / Redo 설계

**편집 세션마다 이력을 독립적으로 관리한다.** `poor-text-editor/core/history.ts`에서 이력 전환을 순수 함수로 구현하고, PoorTextEditor 내부의 EditorProvider가 해당 세션의 상태를 소유한다. 적용 또는 취소로 세션이 종료되면 이력을 폐기한다. 이력은 MInformStore나 DB에 저장하지 않는다.

```typescript
interface Snapshot {
  paragraphs: readonly Paragraph[]
  selection: EditorSelection | null
}

interface EditHistory {
  past: readonly Snapshot[]
  present: Snapshot
  future: readonly Snapshot[]
}
```

| 명령 | 처리 규칙 |
|---|---|
| 새 편집 | 변경 전 상태를 past 끝에 추가하고 present를 교체하며 future를 비운다 |
| Undo | present를 future 끝에 추가하고 past의 마지막 항목을 꺼내 복원한다 |
| Redo | present를 past 끝에 추가하고 future의 마지막 항목을 꺼내 복원한다 |
| 커서 이동과 선택 | present의 선택만 갱신한다. 이력을 추가하거나 future를 비우지 않는다 |

**편집 단위 제안**  같은 위치에서 이어지는 타이핑은 묶는다. 커서 이동 시 묶음을 종료한다. Space와 Enter는 각각 자동 서식과 함께 한 단계로 처리한다. 붙여넣기와 선택 치환도 각각 한 단계다. 한글 조합 도중에는 기록하지 않고 확정 시 한 번 기록한다.

**복원과 단축키**  문단을 불변 갱신해 변경 없는 문단은 공유한다. 복원 시 토큰을 다시 계산하고 렌더링 후 선택 범위를 복구한다. 활성 편집기에서 Ctrl/Cmd+Z는 Undo, Ctrl/Cmd+Shift+Z와 Windows의 Ctrl+Y는 Redo로 연결한다. 툴바와 키보드는 같은 명령을 호출한다. 브라우저 기본 이력과 중복 실행을 막고, 해당 스택이 비어 있으면 버튼을 비활성화한다.

**모듈 경계**  `codec.ts`가 수정 시작과 적용 시 변환을 맡는다. `editorReducer.ts`는 문단과 선택만 변경한다. `tokenize.ts`는 아래 `scanWords`가 만든 범위와 편집 상태로 서식을 계산한다. React 컴포넌트는 입력을 명령으로 전달하고 결과를 표시한다. View와 편집기는 같은 서식 규칙을 사용한다.

```typescript
function openDraft(data: string[][], nextId: () => string): Paragraph[] {
  return (data.length ? data : [[]]).map(words => ({
    id: nextId(),
    text: words.join(" ")
  }))
}

function scanWords(text: string): Token[] {
  return Array.from(text.matchAll(/[^ \t]+/g), match => ({
    from: match.index!,
    to: match.index! + match[0].length
  }))
}

function serialize(rows: readonly Paragraph[]): string[][] {
  if (!rows.length) return [[]]
  return rows.map(({ text }) =>
    scanWords(text).map(({ from, to }) => text.slice(from, to))
  )
}

function mergeMessage(current: MiCtx, data: string[][]): MiCtx {
  return {
    ...current,
    CodeMessage: { ...current.CodeMessage, data }
  }
}
```

기존 단어 배열에 경계가 없다면 한 문단으로 이관한다. 과거 줄바꿈은 복구할 수 없다. 저장 버전은 API나 스키마에서 명시한다. 빈 배열만 보고 버전을 추정하지 않는다. 자동 서식은 로드 시 규칙을 다시 적용한다. 수동 서식을 유지하려면 범위와 스타일을 저장할 계약이 추가로 필요하다.

**동시 편집 예시**  A와 B의 수정 버튼을 차례로 누르면 두 세션이 열린다. A를 적용하면 Store는 A′와 B를 갖고, B의 입력은 계속 로컬 초안에 남는다. 이어서 B를 적용하면 최신 Store에서 B만 바꿔 A′와 B′가 모두 남는다. 편집 시작 시 복사한 목록 전체를 다시 쓰면 A′를 잃을 수 있다.

## 5. 구현 경계와 렌더링

| 권장 위치 | 책임 |
|---|---|
| 호스트의 MiCtxItem | Store 선택 구독, 수정 모드, 적용 시 최신 데이터 병합 |
| poor-text-editor/core | codec, tokenize, formatting, commands, selection, history를 순수 TypeScript로 구현 |
| poor-text-editor/store | 세션별 Provider와 상태 전환, 선택 구독 |
| poor-text-editor/hooks | 브라우저 입력, IME, DOM 선택과 논리 좌표 변환 |
| poor-text-editor/components | 편집 영역, 문단, 서식 표시, 툴바, 적용 및 취소 |
| poor-text-editor/index.ts | 외부 컴포넌트와 공개 타입만 내보내기 |

- 편집 중 한 문단의 text만 원본이다. 토큰 사이의 공백과 탭도 렌더링한다. 브라우저의 자동 줄바꿈을 데이터에 저장하지 않는다. 빈 문단에도 커서를 놓을 수 있어야 한다.
- 범위는 문단 기준 UTF-16 오프셋 [from, to)로 통일한다. 문단 분할 시 왼쪽 ID를 유지하고 오른쪽에 새 ID를 발급한다. 문단 시작에서 Backspace를 누르면 앞 문단과 합친다.
- 단어 범위 계산과 서식 확정을 분리한다. 로드한 단어는 확정 상태로 표시하고 새로 입력 중인 단어는 Space 또는 Enter 전까지 확정을 미룬다. 확정 여부가 원문만으로 구별되지 않으면 미확정 범위만 세션과 Undo 스냅샷에 추가한다. 커서 이동만으로 확정된 서식이 사라지지 않아야 한다.
- 기존 규칙이 있으면 재사용한다. 규칙이 없으면 기본 서식과 교체 가능한 판정 함수를 제공하고 테스트용 규칙으로 확정 동작을 검증한다. 예시 단어를 제품 규칙으로 하드코딩하지 않는다.
- 변경 없는 문단 참조와 목록 키 순서를 유지한다. 입력마다 전체 직렬화를 피한다. 일반 입력 중 MInformStore 쓰기 0회, 변경 적용 시 1회다. 긴 문서 최적화는 측정 후 진행한다.

## 6. 단계별 구현 계획

1. **목록과 조회**  기존 Store에 hydrate하고 전 항목이 View로 시작하는지 확인한다. 중첩 배열과 공백 정규화을 검증한다.

2. **편집 엔진**  DOM 없이 삽입, 분할, 병합, 토큰 재계산, Undo/Redo를 구현한다. 입력 예시별 원문과 커서가 일치하면 다음 단계로 간다.

3. **편집과 적용**  가상화 없이 항목별 Provider를 연결한다. A와 B 동시 수정, 적용, 취소, 한글 조합을 검증한다.

4. **저장 형식 전환**  기존 단어 배열을 한 문단으로 이관하고 ID 및 단어 순서를 대조한다. DB 쓰기 시점은 별도로 정한다.

5. **검증**  저장소의 타입 검사, 린트, 단위 및 통합 테스트와 가능한 브라우저 테스트를 실행한다. 한글 조합과 실제 커서 복원을 자동으로 검증하지 못하면 수동 재현 절차를 남긴다.

## 7. 테스트 체크리스트

- [ ] 최초 조회 후 모든 항목이 View이고 편집기 인스턴스는 없다. 부모 리렌더로 hydrate가 반복되거나 초안이 초기화되지 않는다.
- [ ] 입력 중 Store 변경이 없고 적용 시 해당 메시지만 한 번 바뀐다. 취소 시 Store는 그대로다.
- [ ] ‘보고’ 뒤 Space 한 번에 토큰 하나만 생기고 두 번째 Space에 빈 단어가 생기지 않는다.
- [ ] 한글 조합 확정 시 마지막 음절이 중복되거나 사라지지 않으며 Enter 한 번에 문단이 두 번 나뉘지 않는다.
- [ ] ‘보고¦서’에서 Enter 후 두 번째 문단 시작에서 Backspace를 누르면 ‘보고서’가 복원되고 토큰도 재계산된다.
- [ ] 연속 Enter, 맨 앞 빈 줄, 마지막 빈 줄과 빈 문서가 저장 후 복원된다. 마지막 미확정 단어도 남는다.
- [ ] `오늘  보고\t완료`와 공백뿐인 다음 줄을 적용하면 `[["오늘","보고","완료"],[]]`가 된다. 다시 열고 그대로 적용해도 배열 값이 같다.
- [ ] 여러 줄 붙여넣기와 선택 치환을 한 번의 Undo로 되돌릴 수 있다. Redo 후 커서와 서식도 일치한다.
- [ ] A에서 Undo를 실행해도 B의 문단과 커서, 이력이 유지된다. A를 다시 열면 이전 세션의 이력이 없다.
- [ ] Undo 후 커서 이동만 하면 Redo가 가능하고 새로 입력하면 Redo가 비활성화된다.
- [ ] 한글 조합을 확정한 뒤 Undo 한 번으로 조합 전 상태가 복원된다. Space와 Enter로 확정한 서식도 구분자와 함께 취소된다.
- [ ] A와 B를 동시에 편집한다. A 적용 후 B의 초안과 커서가 유지되고 B 적용 후에도 A의 변경이 남는다. B 취소 시에는 B의 기존 값이 유지된다.
- [ ] 이전 버전에서 변환한 메시지의 id와 전체 단어 순서가 보존된다. 가변 길이 행과 빈 행도 DB 왕복 후 동일하다.
- [ ] 표준화된 데이터에 대해 serialize(openDraft(data, nextId)) 결과가 원본과 같다. 빈 입력 배열은 [[]]로 정규화한다.

## 8. 저장소 확인 후 결정할 사항

| 결정할 문제 | 제안 | 확인할 사항 |
|---|---|---|
| MiCtx 식별자 | 기존 Store의 안정적인 기본 키 사용 | 메시지 ID의 고유 범위 |
| DB 쓰기 시점 | 적용 시 Store 갱신까지 수행 | 즉시 저장 또는 별도 일괄 저장, 실패 시 재시도 |
| 동일 항목 외부 변경 | 버전 충돌 시 초안 유지 | 서버 버전 제공 여부 및 충돌 처리 UI |

기존 저장 흐름을 유지한다. 적용과 동시에 DB에 쓰는 동작을 임의로 추가하지 않는다. DB 변경이 필요하면 저장소 관례에 맞게 마이그레이션 파일과 검증 절차를 준비한다. 같은 항목의 충돌 감지 수단이 없다면 그 한계를 보고한다.

## 9. 후속 작업과 결과 보고

1차 버전에서는 전체 문단을 렌더링한다. 이후 문단 ID를 키로 가변 높이 가상화를 도입하고, IME 조합 중인 문단 유지와 화면 밖 선택 복구를 검증한다.

작업이 끝나면 변경 파일과 설계 선택, 실행한 명령과 결과, 미검증 항목, DB 전환 시 필요한 조치와 남은 결정을 보고한다. 실제로 실행한 테스트와 제안한 테스트를 구분한다.

