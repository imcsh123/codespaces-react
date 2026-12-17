# PoorTextEditor Playground

React, TypeScript, Zustand로 만든 메시지 편집기 테스트 환경입니다. Node.js 22.15에서 검증했습니다.

**[PoorTextEditor 개발 가이드](docs/PoorTextEditor-Development.md)**에서 전체 아키텍처와 입력 처리 흐름을 다이어그램으로 볼 수 있습니다. [커스텀 단어 확장](docs/PoorTextEditor-Development.md#커스텀-단어-확장)과 [테스트 및 디버깅](docs/PoorTextEditor-Development.md#테스트와-디버깅)도 다룹니다.

```sh
npm ci
npm start
```

[로컬 테스트 화면](http://localhost:3000)에서 예시 메시지 3개가 읽기 모드로 열립니다. 새로고침하거나 상단 **초기화**를 실행하면 변경 사항과 초안이 사라집니다.

## 직접 확인하기

1. 주간 회의록과 개발 작업 메모에서 각각 **수정**을 누릅니다. 두 본문에 서로 다른 내용을 입력합니다. **스토어 미리보기**에는 선택한 항목에 마지막으로 적용한 `CodeMessage`가 표시됩니다.
2. 첫 항목에서 **적용**을 누르고 두 번째 항목에서 실행 취소와 다시 실행을 해 봅니다. 두 번째 항목을 취소하면 첫 항목의 적용 결과만 남습니다.
3. **메시지 추가**로 빈 항목을 만들고 수정합니다. 단어 뒤에 Space, Enter 또는 Tab을 입력하면 일반 단어는 회색, `*` 또는 `#`으로 시작하는 단어는 파란색, 숫자가 포함된 단어는 주황색으로 표시됩니다. `#회의2`와 `*중요1`에는 파란색이 우선 적용됩니다. Tab은 탭 문자를 삽입합니다. Esc로 편집 도구에 이동할 수 있습니다.
4. 공백을 두 번 넣거나 탭과 빈 문단을 추가한 뒤 적용합니다. 단어 사이 공백은 하나로 줄고 빈 문단은 JSON의 `[]`로 남습니다. 모바일에서는 항목의 **데이터 보기**로 미리보기에 이동합니다.

### 단어 편집

- 단어 중간에서도 **Ctrl+Enter**로 단어 전체의 서식을 확정하고 커서를 단어 앞으로, **Ctrl+Shift+Enter**로 확정하고 뒤로 옮길 수 있습니다. 공백이나 줄바꿈은 추가되지 않습니다. macOS에서는 Ctrl 대신 ⌘도 사용할 수 있습니다.
- 클릭하면 단어 전체를 선택합니다. 더블클릭하면 해당 단어만 원문으로 바뀌고 끝에 커서가 놓입니다. 다른 단어를 클릭하면 이전 단어가 확정됩니다.
- 좌우 화살표로 확정 단어의 경계와 편집 중인 글자 사이를 이동합니다. Shift를 누른 채 이동하거나 단어를 마우스로 드래그하면 범위를 선택합니다.
- 단어 뒤의 Backspace는 마지막 글자를 지우고 원문 편집을 시작합니다. 선택 후 Delete는 선택 범위를 삭제합니다. 특수 단어의 × 버튼으로도 삭제할 수 있습니다.
- 복사와 잘라내기는 단어의 원문과 공백만 사용합니다. 붙여넣기는 일반 텍스트로 처리합니다. 아이콘 및 버튼의 문구는 본문에 포함되지 않습니다.

### 실제 한글 입력기 확인

운영체제별 한글 입력기와 모바일 키보드에서는 다음 동작을 직접 확인할 수 있습니다.

- 주간 회의록에서 ‘기획팀’을 더블클릭하고 왼쪽 화살표로 중간에 커서를 놓은 뒤 한글을 입력합니다. 조합 중에도 ‘14:00’, ‘주간’, 다른 문단의 ‘#디자인’은 원래 서식이 유지되어야 합니다.
- 빈 본문에 두벌식으로 ‘보고서’를 입력하고 마지막 음절 조합 중 Enter를 누릅니다. 확정에만 쓰인 Enter는 줄을 추가하지 않고, 실제 줄바꿈은 한 번만 반영되어야 합니다. 마지막 음절도 한 번만 남아야 합니다.
- ‘보고’와 ‘서’ 사이에서 Enter를 누르고 다음 문단 처음에서 Backspace를 누릅니다. ‘보고서’가 복원되고 커서는 ‘서’ 앞에 있어야 합니다.
- 마지막 음절을 조합하는 중 **적용**을 누르고, 미리보기와 다시 연 본문에서 마지막 음절이 보존되는지 확인합니다.
- 조합을 한 번 확정한 뒤 Ctrl/⌘+Z로 조합 전 상태를 복원합니다. Ctrl/⌘+Shift+Z 또는 Ctrl+Y로 다시 실행합니다.

## 구현 위치

- `src/fixtures.ts`에서 가상 조회 결과를 생성합니다. `src/App.tsx`가 처음 한 번 `src/MinformStore.ts`의 Zustand 스토어에 넣습니다. 메시지 ID를 항목 키로 사용합니다.
- `src/MiCtxList.tsx`가 항목별 편집 여부와 시작 메시지를 보관합니다. 같은 키의 메시지 참조가 바뀌면 적용을 거절하고 초안을 유지합니다. `src/Inspector.tsx`가 적용된 메시지를 표시합니다.
- `src/poor-text-editor`는 세션마다 별도 Zustand 스토어를 만듭니다. 문단은 ID가 있는 단어와 구분자 배열을 갖습니다. 선택은 문단 ID와 원문 UTF-16 오프셋으로 보관하고 `hooks/domSelection.ts`가 실제 노드 위치와 변환합니다.
- `components/EditableRoot.tsx`는 하나의 contentEditable 영역에 확정 단어를 편집 불가 컴포넌트로 넣습니다. 조합 중에는 브라우저가 임시 DOM을 관리하고 `hooks/composition.ts`가 조합을 마칠 때 원래 DOM을 복구합니다. 확정한 입력만 모델과 이력에 한 번 반영됩니다.

## 단어 분류와 컴포넌트 변경

1. [formatting.ts](src/poor-text-editor/core/formatting.ts)의 `Mark`에 유형 이름을 추가하고 `formatWord(word)`에서 판정합니다. 먼저 일치하는 조건이 우선합니다. [wordNode.ts](src/poor-text-editor/core/wordNode.ts)의 `makeNode`가 새 단어를 만들거나 내용을 바꿀 때 호출합니다.
2. [MessageWords.tsx](src/MessageWords.tsx)의 `messageWords`에 유형별 컴포넌트를 등록합니다. [MiCtxList.tsx](src/MiCtxList.tsx)에서 동일한 매핑을 `MessageView`와 `PoorTextEditor`의 `wordComponents`로 전달합니다. 등록하지 않은 유형은 원문을 표시하는 기본 컴포넌트를 사용합니다.
3. 색상과 안내 예시는 [editor.css](src/poor-text-editor/components/editor.css)와 [Inspector.tsx](src/Inspector.tsx)에서 수정합니다. [editor.test.ts](src/poor-text-editor/core/editor.test.ts)에 우선순위가 겹치는 단어를 추가해 확인합니다.

예를 들어 숫자 단어에 직접 편집 버튼을 붙일 수 있습니다.

```tsx
import type { WordComponentProps, WordComponents } from './poor-text-editor'

function Amount({ word, isSelected, readOnly, onEdit }: WordComponentProps) {
  return (
    <div className="mark numeric" data-selected={isSelected}>
      {word.text}
      {!readOnly && <button type="button" onClick={onEdit}>수정</button>}
    </div>
  )
}

export const messageWords: WordComponents = { numeric: Amount }
```

`onChange(text)`는 문자열을 교체하고 유형을 다시 판정합니다. `onDelete()`는 해당 단어를 삭제합니다. 자체 이벤트를 처리할 요소는 버튼을 쓰거나 `data-word-control` 속성을 지정합니다. ID는 편집 세션 내에서 사용하며 적용 결과는 `string[][]`입니다. 컴포넌트 내부 상태는 재마운트 시 초기화되므로 저장할 정보는 원문에서 복원할 수 있어야 합니다.

## 검사

```sh
npm run typecheck
npm run lint
npm test -- --run
npm run build
```

Vitest로 편집 엔진, 한글 조합 이벤트, 독립 세션, 충돌 거절과 데이터 변환을 검사합니다.

## DB 연동 시 확인할 사항

현재 저장 범위는 메모리입니다. `fixtures.ts`의 변환 예시는 버전 1의 단어 배열을 ID와 순서를 유지한 단일 문단으로 옮기고, 버전 2의 중첩 배열은 그대로 읽습니다. 기존 데이터에 없는 줄바꿈은 복원할 수 없습니다.

실제 연동 시 API나 스키마에 버전을 명시하고 길이가 다른 문단과 빈 문단이 JSON 필드 또는 순서가 있는 문단 테이블을 거쳐 그대로 돌아오는지 검증해야 합니다. 서버 버전으로 동시 변경을 감지하고 DB 쓰기 시점과 실패 시 재시도 방식을 정해야 합니다.
