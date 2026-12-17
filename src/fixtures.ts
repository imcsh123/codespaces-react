import type { CodeMessage, MiCtx } from './MinformStore'

type StoredMessage = { version: 1, id: number, data: string[] }
  | ({ version: 2 } & CodeMessage)

export function decodeMessage(message: StoredMessage): CodeMessage {
  return {
    id: message.id,
    data: message.version === 1 ? [message.data] : message.data,
  }
}

export function mockMessages(): MiCtx[] {
  return [
    {
      title: '주간 회의록',
      CodeMessage: decodeMessage({ version: 2, id: 1, data: [
        ['오늘', '14:00', '기획팀', '주간', '회의'],
        ['@지민', '신규', '화면', '시안', '공유'],
        ['다음', '주까지', '피드백을', '정리해', '주세요.', '#디자인'],
      ] }),
    },
    {
      title: '개발 작업 메모',
      CodeMessage: decodeMessage({ version: 2, id: 2, data: [
        ['에디터의', '한글', '입력과', '실행', '취소를', '테스트합니다.'],
        ['@현우', '모바일', '환경도', '확인해', '주세요.', '#개발', '#테스트'],
      ] }),
    },
    {
      title: '팀 공지사항',
      CodeMessage: decodeMessage({ version: 2, id: 3, data: [
        ['*중요', '내일', '10:30', '전체', '팀', '미팅이', '있습니다.'],
        ['회의실', 'A10에서', '만나요!', '#공지'],
      ] }),
    },
  ]
}
