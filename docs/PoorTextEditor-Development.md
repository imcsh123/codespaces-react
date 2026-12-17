# PoorTextEditor 개발 가이드

[실행 방법](../README.md) · [공개 API](../src/poor-text-editor/index.ts) · [최초 구현 지시서](../PoorTextEditor.md)

PoorTextEditor는 한 문단 안에 편집 가능한 원문과 독립적인 React 단어 컴포넌트를 함께 표시한다. **서식 확정**은 단어를 컴포넌트로 표시하는 세션 내부 동작이다. **적용**은 문서 전체를 `string[][]`로 변환해 호스트에 전달하는 동작이다. 두 동작의 차이가 이 편집기의 데이터 흐름을 이해하는 출발점이다.

| 찾는 내용 | 읽을 곳 |
|---|---|
| 화면 구성과 상태 소유권 | [전체 아키텍처](#전체-아키텍처) · [호스트 연동](#호스트-연동) |
| 문단·단어 모델과 저장값 | [문서 모델](#문서-모델) · [단어 분류와 렌더링](#단어-분류와-렌더링) |
| 키 입력과 서식 확정 | [입력 처리](#입력-처리) · [서식 확정과 단축키](#서식-확정과-단축키) |
| 커서 위치, 드래그, 한국어 입력 | [커서와 선택](#커서와-선택) · [한글 조합](#한글-조합) |
| 이력, 적용, 취소, 충돌 | [실행 취소와 다시 실행](#실행-취소와-다시-실행) · [적용과 충돌 처리](#적용과-충돌-처리) |
| 유형과 UI 추가, 오류 진단 | [커스텀 단어 확장](#커스텀-단어-확장) · [테스트와 디버깅](#테스트와-디버깅) |

다이어그램은 Mermaid를 지원하는 Markdown 미리보기에서 볼 수 있다. 예시의 `│`는 커서, `␠`는 공백 한 칸, `↵`는 문단 경계다.

## 전체 아키텍처

`App`이 예시 데이터를 준비하고 `MiCtxItem`이 편집기를 열고 닫는다. 두 항목을 동시에 수정하면 각각 별도의 `EditorProvider`가 생긴다. 입력할 때마다 바뀌는 값은 해당 세션의 `history.present`에 있다.

```mermaid
flowchart TB
  subgraph Host["호스트 · 테스트 페이지"]
    App["App · mockMessages()"] -->|hydrate| Store[("MinformStore")]
    Store -->|order| List["MiCtxList"]
    List -->|메시지 ID| Item["MiCtxItem"]
    Store -->|해당 MiCtx| Item
    Store -->|선택한 저장값| Inspector["Inspector"]
    Item -->|읽기| View["MessageView"]
  end
  subgraph Session["메시지 한 건의 편집 세션"]
    Editor["PoorTextEditor"] --> Provider["EditorProvider"]
    Provider --> History[("history · 문단과 선택 이력")]
    Provider --> IME[("ime · 조합과 적용 대기")]
    History --> Root["EditableRoot"]
    History --> Toolbar["Toolbar"]
    IME --> Toolbar
    Root -->|입력 이벤트| Hooks["입력과 선택 훅"]
    Hooks -->|명령| Core["core · 순수 함수"]
    Core -->|새 스냅샷| History
  end
  Item -->|수정 시 initialData| Editor
  Toolbar -->|onApply 또는 onCancel| Item
  Item -->|applyMessage| Store
  View --> Renderer["WordRenderer"]
  Root -->|확정 단어| Renderer
  Renderer --> Widget["유형별 컴포넌트"]
```

| 소유자 | 값과 수명 | 관련 코드 |
|---|---|---|
| 호스트의 Zustand 스토어 | 적용된 `items`와 표시 순서 `order`. 새로고침하면 예시 데이터로 돌아간다. | [MinformStore.ts](../src/MinformStore.ts) |
| `App` | 미리보기 대상 ID, 다이얼로그, 초기화 세대. 초기화하면 목록의 React key가 바뀌어 모든 세션이 닫힌다. | [App.tsx](../src/App.tsx) |
| `MiCtxItem` | `draft`에는 편집 시작 시점의 `CodeMessage` 참조가 들어간다. `conflict`는 충돌 안내를 제어한다. | [MiCtxList.tsx](../src/MiCtxList.tsx) |
| `EditorProvider` | 마운트 시 `createSession`으로 생성한 두 개의 Zustand vanilla 스토어, ID 생성기, 편집 영역과 툴바의 ref를 보관한다. | [EditorProvider.tsx](../src/poor-text-editor/store/EditorProvider.tsx) |
| 브라우저와 입력 훅 | 실제 DOM 선택, 조합 중 임시 DOM, 포인터 드래그 시작점. 훅이 모델의 선택과 동기화한다. | [useEditorInput.ts](../src/poor-text-editor/hooks/useEditorInput.ts) · [useWordPointer.ts](../src/poor-text-editor/hooks/useWordPointer.ts) |

**세션을 유지하는 조건**은 같은 항목의 편집기가 같은 React key 아래에 마운트되어 있는 것이다. 목록 순서가 바뀌어도 메시지 ID를 key로 쓰면 다른 항목의 초안이 유지된다. `initialData`를 다시 전달해도 열린 세션은 재초기화되지 않는다. 새 문서를 열 때는 호스트가 세션을 교체한다.

## 호스트 연동

[공개 진입점](../src/poor-text-editor/index.ts)은 `PoorTextEditor`, `MessageView`와 관련 타입을 내보낸다. 편집기는 호스트의 `MiCtx`나 저장소를 직접 참조하지 않는다. 아래 예시는 `src`에서 가져와 쓰는 최소 연결이다.

```tsx
import { PoorTextEditor, MessageView, type PoorTextEditorProps } from './poor-text-editor'
import { messageWords } from './MessageWords'

function MessageBody({ editing, initialData, onApply, onCancel }:
  PoorTextEditorProps & { editing: boolean }) {
  if (!editing) return <MessageView data={initialData} wordComponents={messageWords} />
  return <PoorTextEditor initialData={initialData} wordComponents={messageWords}
    onApply={onApply} onCancel={onCancel} />
}
```

| 입력 | 계약 |
|---|---|
| `initialData: string[][]` | 세션의 시작값. 최초 커서는 마지막 문단 끝에 놓인다. |
| `wordComponents?: WordComponents` | 유형별 표시 컴포넌트. 읽기와 편집 양쪽에 같은 매핑을 전달한다. |
| `onApply(data)` | 직렬화 결과를 받는다. 호스트가 갱신 성공을 확인하고 편집기를 닫는다. |
| `onCancel()` | 호스트가 그 항목의 세션을 해제한다. 적용된 데이터는 유지된다. |

실제 호스트는 [MiCtxItem](../src/MiCtxList.tsx)에서 읽기 중에는 최신 메시지를, 편집 중에는 시작 참조의 `data`를 전달한다. 빈 메시지의 읽기 화면에는 별도 안내 문구를 표시한다.

## 문서 모델

바깥 배열의 원소 하나가 문단이고 안쪽 배열의 원소 하나가 단어다. 문단 안에서 연속된 공백과 탭은 하나의 `SeparatorNode`가 된다. 아래는 첫 문단에 공백 두 칸과 탭을 넣고 마지막 단어를 입력 중인 상태다.

```mermaid
flowchart TB
  S["Snapshot"] --> P["paragraphs"]
  S --> R["selection · anchor와 focus"]
  P --> A["문단 1 · 오늘␠␠14:00⇥보고"]
  P --> B["문단 2 · 빈 줄"]
  A --> W1["오늘<br/>normal · confirmed"]
  A --> G1["공백 두 칸<br/>separator"]
  A --> W2["14:00<br/>numeric · confirmed"]
  A --> G2["탭 한 개<br/>separator"]
  A --> W3["보고<br/>normal · pending"]
  B --> Empty["children 없음"]
```

| 단계 | 첫 문단과 빈 두 번째 문단의 표현 |
|---|---|
| 편집 중 `Paragraph.text` | `"오늘  14:00\t보고"`와 `""` |
| 적용 후 `CodeMessage.data` | `[["오늘","14:00","보고"],[]]` |
| 다시 열었을 때 | `"오늘 14:00 보고"`와 `""`. 모든 단어가 확정 상태다. |

- [codec.ts](../src/poor-text-editor/core/codec.ts)의 `openDraft`는 단어를 공백 하나로 연결하고 빈 입력 배열을 빈 문단 하나로 정규화한다. `serialize`는 상태와 관계없이 모든 단어의 원문을 순서대로 추출한다. 공백뿐인 문단은 `[]`, 빈 문서는 `[[]]`다.
- [types.ts](../src/poor-text-editor/core/types.ts)의 `Paragraph.children`은 `WordNode | SeparatorNode` 배열이다. [wordNode.ts](../src/poor-text-editor/core/wordNode.ts)의 `paragraph()`가 자식 원문을 이어 붙여 `text`를 계산한다. 노드를 바꿀 때 이 함수로 캐시도 갱신한다.
- 문단·단어·구분자 ID는 세션마다 생성한다. 같은 문자열이 반복돼도 ID가 다르다. 저장 결과에는 유형, ID, 선택, UI 상태, 이력이 포함되지 않는다.
- [fixtures.ts](../src/fixtures.ts)의 `decodeMessage`는 버전 1의 단어 배열 전체를 한 문단으로 감싸고 버전 2의 문단 구조는 유지한다. 현재 프로젝트는 메모리에서 동작한다.

## 단어 분류와 렌더링

**유형**은 문자열에 따라 결정되고 **상태**는 그 단어를 지금 어떻게 보여 줄지를 결정한다. 예를 들어 `기획2팀`은 입력 직후에도 `numeric`이지만 `pending` 동안은 원문으로 보인다.

```mermaid
flowchart TD
  Text["runs로 나눈 문자열"] -->|공백과 탭| Sep["SeparatorNode · 간격 보존"]
  Text -->|단어| Classify["formatWord<br/>첫 일치 조건 선택"]
  Classify --> Special["1 · 첫 글자가 * 또는 #<br/>special"]
  Classify --> Numeric["2 · 십진 숫자 포함<br/>numeric"]
  Classify --> Normal["3 · 그 외 모든 단어<br/>normal"]
  Special --> Status["WordNode<br/>상태에 따라 표시"]
  Numeric --> Status
  Normal --> Status
  Status -->|pending| Raw["편집 가능한 원문 span"]
  Status -->|confirmed| Wrap["WordRenderer<br/>편집 불가 div"]
  Wrap -->|유형 등록됨| Component["wordComponents에서 선택"]
  Wrap -->|미등록| Fallback["DefaultWord"]
  style Special fill:#e4eeff,stroke:#739ced,color:#205ed2
  style Numeric fill:#fff0d6,stroke:#de9c52,color:#a4530a
  style Normal fill:#eff3f8,stroke:#8794a9,color:#34435e
```

[formatting.ts](../src/poor-text-editor/core/formatting.ts)의 `formatWord`는 위에서 먼저 일치한 분류를 반환한다. `makeNode`가 단어를 만들거나 변경할 때 호출한다.

| 유형 | 판정 예 | 현재 UI |
|---|---|---|
| `special` | `#123`, `*중요`, `#` | 파란색. 편집 화면에 삭제 버튼이 붙는다. |
| `numeric` | `14:00`, `A10`, `보고서２` | 주황색. 시간 모양이면 시계, 그 외에는 해시 아이콘이 붙는다. |
| `normal` | `오늘`, `@지민`, `!` | 기본 컴포넌트가 원문을 표시한다. |

숫자 판정은 유니코드 십진 숫자 `\p{Nd}`를 사용한다. [MessageWords.tsx](../src/MessageWords.tsx)의 시계 아이콘 조건은 문자열 모양을 검사하며 시각의 유효 범위까지 검증하지 않는다.

[MessageView](../src/poor-text-editor/components/FormattedText.tsx)는 읽기 전용 노드를 만들고 [EditableRoot](../src/poor-text-editor/components/EditableRoot.tsx)는 세션의 노드를 읽는다. 두 경로 모두 [WordRenderer](../src/poor-text-editor/components/WordRenderer.tsx)를 사용한다. [tokenize.ts](../src/poor-text-editor/core/tokenize.ts)의 `tokenize`는 이미 생성한 노드에서 범위·유형·상태를 추출하는 도구다. 실제 화면에서 분류를 바꿀 때는 `formatWord`를 수정한다.

## 입력 처리

[useEditorInput](../src/poor-text-editor/hooks/useEditorInput.ts)이 브라우저 이벤트를 명령으로 변환한다. 문자를 넣고 지우는 작업은 모두 `Change = { from, to, text }`로 표현할 수 있다. `from === to`이면 삽입, `text === ''`이면 삭제, 양쪽이 모두 있으면 치환이다.

```mermaid
flowchart TD
  K["keydown · 구분키와 삭제"] --> C["선택 범위와 바꿀 문자열"]
  B["beforeinput · 일반 텍스트"] --> C
  P["paste 또는 cut"] --> C
  I["compositionend · 확정 문자열"] --> C
  C --> Replace["replaceRange"]
  Replace --> Join["앞부분 + 삽입 문자열 + 뒷부분"]
  Join --> Rows["개행으로 문단 분리 후 노드 재구성"]
  Rows --> Next["새 문단 배열과 삽입 끝 커서"]
  F["Ctrl+Enter 계열"] --> Confirm["confirmWord · 상태와 커서만 변경"]
  Next --> Save["commit · 세션 이력 갱신"]
  Confirm -->|대상 단어가 있을 때| Save
  Save --> Render["React 렌더링"]
  Render --> Restore["useLayoutEffect · DOM 선택 복원"]
```

### 문자열을 바꾸는 과정

[editorReducer.ts](../src/poor-text-editor/core/editorReducer.ts)의 `replaceRange`는 텍스트 전체를 다시 열지 않고 변경이 걸친 문단을 다시 조립한다.

1. CRLF와 CR을 LF로 정규화한다. 문서 기준 `[from, to)`를 시작·끝 문단의 위치로 바꾼다.
2. 시작 문단에서 선택 앞부분, 끝 문단에서 선택 뒷부분을 꺼내고 그 사이에 입력을 넣는다.
3. 개행으로 문단을 나눈다. 첫 문단은 왼쪽 ID를 유지하고 추가 문단에 새 ID를 준다. 화면 너비 때문에 자동으로 꺾인 줄은 같은 문단에 속한다.
4. `runs`로 단어와 구분자를 나눈다. 남은 앞부분의 시작 위치와 뒷부분의 끝 위치로 기존 노드를 찾는다. 같은 문자열이 반복돼도 위치로 구분한다. 분할된 두 조각이 같은 ID를 쓰지 않도록 사용한 ID를 기록한다.
5. 원문과 상태가 유지되는 노드는 객체를 재사용한다. 새 선택 위치는 `from + 정규화한 입력의 길이`다.

| 기능 | 입력과 결과 | 처리 지점 |
|---|---|---|
| 선택 치환 | `오늘 [회의] 예정`에 `발표` 입력 → `오늘 발표│ 예정` | `bounds`로 선택 방향을 정렬해 치환 |
| 문단 분할 | `보고│서` + Enter → `보고↵│서` | `replaceRange`에 LF 삽입 |
| 문단 병합 | `보고↵│서` + Backspace → `보고│서` | 개행 삭제. 커서가 합쳐진 단어 안에 있으면 원문 편집을 연다. |
| 복사 | 화면에 시계 아이콘과 `14:00`이 보이면 클립보드에 `14:00`만 복사 | 문단 원문을 LF로 이어 선택 범위만 추출 |
| 잘라내기 | 선택 원문 복사 후 해당 범위를 빈 문자열로 치환 | `onClipboard`에서 한 번 편집 |
| 붙여넣기 | 여러 줄, 연속 공백, 탭을 유지하고 한 단계로 기록 | `text/plain`을 읽어 한 번 치환 |

`keydown`에서 처리하는 키는 기본 동작을 막아 같은 입력을 이중 실행하지 않게 한다. 새로운 브라우저 입력을 지원할 때는 `beforeinput` 분기도 확인한다. 현재 이 핸들러는 일반 입력의 기본 동작을 먼저 막으므로 처리 분기가 없는 `inputType`은 무시된다.

## 서식 확정과 단축키

`pending`과 `confirmed`는 모델에 저장되는 두 상태다. 한글 조합 여부는 별도의 `ime.active`가 관리한다.

```mermaid
stateDiagram-v2
  state "원문 편집 · pending" as Raw
  state "컴포넌트 표시 · confirmed" as Ready
  [*] --> Ready : 문서 열기
  [*] --> Raw : 새 단어 입력
  Ready --> Ready : 한 번 클릭해 선택
  Ready --> Raw : 더블클릭 또는 문자 추가
  Raw --> Raw : 입력 계속
  Raw --> Ready : 구분자 입력 또는 명시적 확정
  Raw --> Ready : 다른 확정 단어 클릭
  Ready --> [*] : 선택 후 삭제
  Raw --> [*] : 마지막 글자 삭제
```

### 한 단어를 끝까지 추적하기

테스트 화면의 **주간 회의록 → 수정**에서 `기획팀`을 더블클릭하고 왼쪽 화살표를 한 번 누른 뒤 `2`를 입력한다. 원문은 `기획2│팀`이고 유형은 이미 `numeric`이다. 같은 문단의 `오늘`과 `14:00`은 기존 컴포넌트를 유지한다.

![기획팀 중간에 숫자 2를 입력한 상태. 기획2팀만 원문으로 표시된다.](assets/doc-pending.png)

| Ctrl+Enter · 단어 앞으로 | Ctrl+Shift+Enter · 단어 뒤로 |
|---|---|
| ![기획2팀의 왼쪽 테두리와 그림자가 강조된 화면](assets/doc-before.png) | ![기획2팀의 오른쪽 테두리와 그림자가 강조된 화면](assets/doc-after.png) |
| `│[기획2팀]` · `before` | `[기획2팀]│` · `after` |

두 결과 모두 단어 ID와 원문이 유지된다. 주황색 컴포넌트의 해시 아이콘은 UI에만 표시된다. 적용 후 첫 문단은 `["오늘","14:00","기획2팀","주간","회의"]`다.

### 입력별 차이

아래 표에서 Ctrl 단축키는 macOS의 ⌘로도 실행할 수 있다.

| 동작 | 원문 변화 | 커서와 표시 |
|---|---|---|
| Space | 공백 한 칸 삽입 | 직전 단어 확정 후 공백 다음으로 이동 |
| Tab | 탭 한 개 삽입 | 직전 단어 확정 후 탭 다음으로 이동 |
| Enter | LF 삽입 | 왼쪽 단어 확정 후 새 문단 처음으로 이동 |
| Ctrl+Enter | 없음 | 편집 중인 단어 전체를 확정하고 시작점으로 이동 |
| Ctrl+Shift+Enter | 없음 | 같은 단어를 확정하고 끝점으로 이동 |
| 다른 확정 단어 클릭 | 없음 | `activate`로 편집 중인 단어를 확정하고 클릭한 단어를 선택 |
| Esc | 없음 | 툴바의 첫 번째 활성 버튼으로 포커스 이동 |

[commands.ts](../src/poor-text-editor/core/commands.ts)의 `confirmWord`는 선택이 접혀 있고 커서가 `pending` 단어의 시작부터 끝 사이에 있을 때만 동작한다. 조건이 맞지 않으면 이전 스냅샷을 반환해 이력도 추가하지 않는다. 단어 중간에서 Space·Tab·Enter를 누르면 구분자가 들어가 단어가 나뉜다.

## 커서와 선택

선택에는 방향이 있다. `anchor`는 시작점, `focus`는 움직이는 끝점이다. 각각의 `Point`는 `{ paragraphId, offset }`이다. 오프셋은 해당 문단 원문의 UTF-16 코드 단위로 센다. 단어 UI의 실제 너비나 아이콘 수는 포함하지 않는다.

```mermaid
flowchart LR
  DOM["브라우저 Selection"] -->|readSelection| Points["anchor와 focus"]
  Points -->|indexOfPoint| Global["문서 전체 위치"]
  Global -->|bounds| Range["치환할 범위"]
  Global -->|pointAt| Points
  Points -->|restoreSelection| DOM
```

예를 들어 `오늘␠14:00`에서 `오늘`은 `[0, 2)`, 공백은 `[2, 3)`, 시간은 `[3, 8)`이다. 다음 문단의 시작은 문서 기준 9다.

```text
offset 2    [오늘]│␠[14:00]    오늘 뒤     → 오른쪽 강조
offset 3    [오늘]␠│[14:00]    14:00 앞    → 왼쪽 강조
범위 3~8    [오늘]␠[14:00]     시간 선택   → 전체 윤곽선
```

- [selection.ts](../src/poor-text-editor/core/selection.ts)는 문단과 문서 오프셋을 변환한다. [domSelection.ts](../src/poor-text-editor/hooks/domSelection.ts)는 `data-row`, `data-node`, `data-edge`로 DOM과 모델을 연결한다. 빈 문단과 확정 단어 바깥쪽의 폭 없는 문자 `U+200B`는 커서를 놓기 위한 DOM 보조 수단이다.
- `remember`는 현재 포커스가 있는 루트에서만 선택을 읽는다. 브라우저가 방금 만든 선택은 `nativeSelectionRef`로 표시한다. 명령으로 생긴 선택은 렌더링 후 `setBaseAndExtent`로 방향까지 복원한다.
- [editor.css](../src/poor-text-editor/components/editor.css)에서 포커스가 있는 편집기의 `data-caret-adjacent` 값에 따라 단어를 2px 띄우고 해당 방향에 굵은 테두리와 그림자를 준다. 범위 선택 중이거나 구분자 중간에 커서가 있으면 이 효과가 없다. **경계에 문자를 바로 붙이면 강조된 단어가 다시 편집 상태로 열린다.**

| 조작 | 구현 동작 |
|---|---|
| 한 번 클릭 / 더블클릭 | `selectWord`가 전체 범위를 선택하거나 원문 편집을 열고 단어 끝에 커서를 놓는다. |
| ← / →, Shift 조합 | 확정 단어는 경계 단위로, 원문은 `Intl.Segmenter`로 나눈 글자 단위로 이동한다. Shift는 anchor를 유지한다. |
| Backspace / Delete | 선택 범위를 삭제한다. 선택이 없으면 앞 또는 뒤의 글자 하나를 지운다. |
| Ctrl+A | 현재 편집기의 처음부터 마지막 문단 끝까지 선택한다. |
| 단어에서 마우스 드래그 | [useWordPointer.ts](../src/poor-text-editor/hooks/useWordPointer.ts)가 4px 이상 이동하면 포인터를 캡처하고 대상 노드 ID로 정방향·역방향 범위를 계산한다. 터치는 이 커스텀 드래그 경로에서 제외한다. |

## 한글 조합

조합 중에는 브라우저가 임시 DOM을 갱신한다. 편집기는 조합 시작 직전의 논리 선택을 고정해 두고 종료 시 완성된 문자열을 한 번 반영한다.

```mermaid
sequenceDiagram
  participant B as 브라우저
  participant H as useEditorInput
  participant O as observeComposition
  participant S as 세션
  B->>H: compositionstart
  H->>S: 현재 선택 기억
  H->>O: DOM 변경 기록 시작
  H->>S: ime.active 켜기
  loop ㅎ → 하 → 한
    B->>O: 텍스트와 자식 노드 변경
  end
  B->>H: compositionend
  H->>O: 관찰 종료 후 변경을 역순으로 복구
  alt 완성된 문자열이 있음
    H->>S: 원래 선택 범위에 한 번 삽입
    opt 서식 확정 예약이 있음
      H->>S: confirmWord 실행
    end
  else 조합 취소
    H->>B: 이전 선택 복원
  end
  H->>S: ime.active 끄기
  opt 적용 대기 중
    H->>S: 최신 문단을 직렬화하여 onApply 호출
  end
```

[composition.ts](../src/poor-text-editor/hooks/composition.ts)의 `MutationObserver`는 문자 변경과 자식 노드 교체를 기록한다. 선택 범위를 한글로 덮어쓸 때는 임시 텍스트 위치를 만들어 커서가 편집 불가 컴포넌트 안에 갇히는 문제를 피한다. 종료 시 React가 알고 있는 노드 구조로 되돌린 뒤 모델 변경을 렌더링한다. 커스텀 단어 내부의 변경은 복구 대상에서 제외한다.

- 조합 중 일반 키 명령과 Undo/Redo를 보류한다. 조합에 소비된 Enter를 줄바꿈으로 재생하지 않는다.
- Ctrl+Enter 계열은 `confirmAfterImeRef`에 방향을 기록한다. 조합 결과가 있을 때 문자 입력과 서식 확정이 각각 이력에 남는다.
- **적용**은 `ime.afterCommit`에 콜백을 저장한다. 조합 처리 후 최신 `history.present`를 읽으므로 마지막 음절까지 포함된다.

## 실행 취소와 다시 실행

[history.ts](../src/poor-text-editor/core/history.ts)의 순수 함수가 세션별 `past`, `present`, `future`를 관리한다. 각 스냅샷은 문단 배열과 선택을 함께 보관한다.

```mermaid
flowchart LR
  A["스냅샷 A<br/>기획│팀"] -->|숫자 2 삽입| B["스냅샷 B<br/>기획2│팀"]
  B -->|Ctrl+Enter| C["스냅샷 C<br/>단어 확정 · 앞에 커서"]
  C -->|Undo| B
  B -->|Redo| C
  B -->|새로운 편집| D["스냅샷 D<br/>기존 Redo 경로 제거"]
```

위 예시에서 A에서 시작한 이력만 추적하면 다음과 같다. 배열 오른쪽이 스택의 끝이다.

| 동작 | past | present | future |
|---|---|---|---|
| 시작 | `[]` | A | `[]` |
| 숫자 2 입력 | `[A]` | B | `[]` |
| Ctrl+Enter | `[A,B]` | C | `[]` |
| Ctrl+Z | `[A]` | B | `[C]` |
| Ctrl+Shift+Z 또는 Ctrl+Y | `[A,B]` | C | `[]` |

- `commit`은 새 편집 시 이전 상태를 `past`에 쌓고 `future`를 비운다. 선택이 접힌 상태의 연속 타이핑은 묶는다. 구분자, 붙여넣기, 선택 치환, 조합 확정은 별도 단계가 된다.
- `select`는 선택만 바꾸고 타이핑 묶음을 끝낸다. 단어 클릭과 더블클릭도 별도 이력을 만들지 않는다. 명시적 서식 확정은 한 번에 취소할 수 있다.
- 툴바, 단축키, 브라우저의 `historyUndo`와 `historyRedo`는 같은 `move`와 `travel`을 사용한다. 편집기마다 스택이 분리되어 있고 세션이 닫히면 폐기된다.

## 적용과 충돌 처리

[Toolbar](../src/poor-text-editor/components/PoorTextEditor.tsx)가 `serialize` 결과를 호스트에 전달한다. 최종 갱신을 결정하는 곳은 [MinformStore.ts](../src/MinformStore.ts)의 `applyMessage`다.

```mermaid
sequenceDiagram
  participant A as A 편집기
  participant S as MinformStore
  participant B as B 편집기
  S-->>A: 시작 참조 A0
  S-->>B: 시작 참조 B0
  Note over A,B: 입력은 각자의 history.present에만 기록
  A->>S: A 결과와 예상 참조 A0
  S-->>A: 일치하면 A1로 교체하고 A 종료
  Note over S,B: B의 초안과 이력은 그대로 유지
  B->>S: B 결과와 예상 참조 B0
  alt B 참조 동일
    S-->>B: B1로 교체하고 B 종료
    Note over S: A1과 B1 모두 유지
  else 외부에서 B 교체
    S-->>B: false 반환
    Note over B: 경고 표시 및 초안 유지
  end
```

1. `MiCtxItem`은 수정 시 보관한 `CodeMessage` 참조를 `expected`로 전달한다.
2. 스토어는 현재 `items[key].CodeMessage`와 참조를 비교한다. 일치하면 최신 항목의 나머지 필드와 목록 순서를 보존하면서 그 메시지의 `data`만 교체한다.
3. 성공하면 해당 편집기가 닫힌다. 실패하면 경고와 초안을 유지한다. 자동 병합은 없으므로 필요한 초안을 복사한 뒤 취소하고 최신 값을 다시 연다.
4. 취소는 해당 세션만 닫는다. 상단 **초기화**는 예시 데이터를 다시 넣고 모든 세션을 종료한다.

**참조 비교의 범위**는 현재 메모리의 불변 갱신이다. 같은 내용도 새 객체로 교체하면 충돌하고, 객체를 제자리에서 변경하면 감지하지 못한다. 서버 연동 시 메시지별 버전을 비교하고, 길이가 다른 행과 빈 행을 DB와 API가 보존하는지 검증해야 한다.

## 커스텀 단어 확장

예를 들어 `@지민`을 독립적인 멘션 컴포넌트로 표시하려면 분류, 표시, 등록을 차례로 바꾼다. 아래 코드는 확장 예시다. 현재 기본 분류에서 `@지민`은 `normal`이다.

### 1. 분류 정책 결정

[formatting.ts](../src/poor-text-editor/core/formatting.ts)에서 `Mark`와 `formatWord`를 함께 수정한다. 이 예시에서는 접두사를 숫자보다 먼저 검사하므로 `@개발2`도 멘션이다.

```ts
export type Mark = 'normal' | 'special' | 'numeric' | 'mention'
export type Formatter = (word: string) => Mark

export const formatWord: Formatter = word => {
  if (word.startsWith('*') || word.startsWith('#')) return 'special'
  if (word.startsWith('@') && word.length > 1) return 'mention'
  if (/\p{Nd}/u.test(word)) return 'numeric'
  return 'normal'
}
```

### 2. 표시 컴포넌트 등록

[MessageWords.tsx](../src/MessageWords.tsx)에 다음 함수를 추가하고 기존 `messageWords` 선언을 교체한다. 이 파일은 이미 `WordComponentProps`와 `WordComponents`를 가져온다.

```tsx
function MentionWord({ word, readOnly, isSelected, onEdit }: WordComponentProps) {
  return (
    <div className="mark mention" data-selected={isSelected}>
      {word.text}
      {!readOnly && <button type="button" onClick={onEdit}>수정</button>}
    </div>
  )
}

export const messageWords: WordComponents = {
  special: SpecialWord,
  numeric: NumericWord,
  mention: MentionWord,
}
```

[App.css](../src/App.css)에 호스트 전용 스타일을 추가할 수 있다.

```css
.word-wrapper > .mark.mention {
  --ink: #653fa4;
  --tint: #f1eaff;
  min-height: 50px;
}
```

`WordRenderer`의 바깥 `div`가 ID와 커서 강조를 관리한다. 내부 컴포넌트는 아이콘과 버튼을 자유롭게 배치할 수 있다. 크기 실험은 실제 줄 배치에 반영되는 `min-height`와 패딩으로 한다. 읽기와 편집 모드에서 버튼 유무에 따라 너비가 달라질 수 있으므로 두 화면 모두 확인한다.

### 3. 이벤트와 저장값 검증

| Prop | 동작과 주의점 |
|---|---|
| `word` | ID, 원문, 유형, 상태를 읽는다. 변경은 콜백을 호출한다. |
| `readOnly` | 읽기 화면에서 참이다. 변경 버튼을 숨긴다. 이 모드의 세 액션은 아무 작업도 하지 않는다. |
| `isSelected` | 선택 범위가 단어 전체를 포함하는지 나타낸다. 커서 인접 강조는 바깥 요소가 담당한다. |
| `onEdit()` | 해당 단어를 원문으로 전환하고 끝으로 이동한다. |
| `onChange(text)` | 한 단어면 ID를 유지하며 유형을 다시 계산한다. 구분자가 포함되면 범위를 치환해 노드를 다시 구성한다. |
| `onDelete()` | 단어 범위만 삭제한다. 양옆의 공백은 적용 전까지 남을 수 있다. |

- `button`, `a`, `input`, `select`, `textarea`, `[role=button]`은 단어 선택 처리에서 제외된다. 별도 이벤트를 처리하는 요소에는 `data-word-control`을 지정한다.
- 컴포넌트 타입이나 부모가 바뀌면 같은 단어 ID라도 React가 다시 마운트할 수 있다. 다시 열었을 때 필요한 정보는 저장한 문자열에서 재구성할 수 있어야 한다.
- [Inspector.tsx](../src/Inspector.tsx)의 서식 가이드도 갱신한다. `@지민`, `@개발2`, `@`, `#123`을 각각 시험하고, 버튼을 클릭한 후 Undo와 적용 결과를 확인한다.

## 테스트와 디버깅

저장소 루트에서 다음 명령을 실행한다. 직접 조작하는 순서는 [README의 테스트 안내](../README.md#직접-확인하기)에 있다.

```sh
npm ci
npm run typecheck
npm run lint
npm test -- --run
npm run build
npm start
```

| 변경하려는 기능 | 우선 확인할 테스트 |
|---|---|
| 단어 분류, 문단 분할, ID 재사용, 직렬화, 이력 | [core/editor.test.ts](../src/poor-text-editor/core/editor.test.ts) |
| 읽기 전용 단어 UI, 기본 컴포넌트와 빈 문단 | [components/words.test.tsx](../src/poor-text-editor/components/words.test.tsx) |
| 방향키, 선택, 단축키, IME, 클립보드, 커스텀 액션 | [components/interaction.test.tsx](../src/poor-text-editor/components/interaction.test.tsx) |
| 동시 편집, 갱신 횟수, 충돌과 취소 | [App.test.tsx](../src/App.test.tsx) |

### 증상별 추적 순서

| 증상 | 첫 확인 지점 | 다음 확인 지점 |
|---|---|---|
| 숫자가 들어가도 색상이 바뀌지 않음 | `makeNode`가 계산한 `wordType`과 `status` | `pending`이면 확정 후 확인한다. `confirmed`이면 컴포넌트 매핑과 CSS를 본다. |
| 앞 단어 대신 뒤 단어가 강조됨 | `selection.focus`의 문단 ID와 오프셋 | `ranges`의 시작·끝과 `data-caret-adjacent`를 대조한다. |
| 커스텀 UI 삽입 후 복사 범위가 어긋남 | `readSelection`이 반환한 anchor·focus | `bounds`와 문단 원문을 비교한다. 아이콘의 DOM 텍스트가 포함됐는지 확인한다. |
| 한글이 사라지거나 두 번 입력됨 | `compositionstart`와 `compositionend` 발생 횟수 | `rollbackRef`, 최종 `event.data`, `commit` 호출 순서를 본다. |
| Undo 후 Redo가 사라짐 | `history.future`가 비워진 시점 | 커서 이동이 `select` 대신 `commit`으로 처리됐는지 확인한다. |
| 다른 항목을 적용했더니 초안이 초기화됨 | `MiCtxItem`의 key와 Provider 마운트 횟수 | `generation` 변경이나 `hydrate` 재호출을 확인한다. |

브라우저에서 확인할 항목은 실제 한글 입력기의 조합·취소, 전체 선택 후 한글 치환, 서로 다른 높이의 단어를 가로지르는 드래그, 줄바꿈 직전의 커서, 모바일 터치 선택이다. jsdom 테스트만으로는 화면 배치와 운영체제별 입력기 동작을 확인하기 어렵다.

현재 버전은 모든 문단을 렌더링한다. 긴 문서에서 성능을 조사할 때는 `EditableRoot`의 문단 순회와 `ranges`, 선택 변환, React 렌더링을 나누어 측정한다. 문단 가상화와 영구 저장은 현재 구현 범위에 포함되지 않는다.
