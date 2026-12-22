// 콕콕! 시험판에 처음 들어갈 때 채워 두는 지어낸 자료
// 보물찾기 방 하나, 콕 대결 방 하나, 저장한 문제 세트 하나가 들어 있어요.
export function demoSeed() {
  const now = Date.now();
  const T = 'demo-teacher';
  const treasures = {
    1: { hint: '칠판 아래 분필 통 옆을 살펴봐요', questions: [
      { type: 'choice', q: '심장은 하루에 대략 몇 번 뛸까요?', choices: ['1천 번', '1만 번', '10만 번', '100만 번'], answer: '3' }] },
    2: { hint: '책꽂이 맨 아래 칸 책 사이에 있어요', questions: [
      { type: 'ox', q: '줄넘기를 하기 전에는 준비운동을 하지 않아도 된다.', answer: 'X' }] },
    3: { hint: '교실 문 뒤쪽을 보세요', questions: [
      { type: 'short', q: '어른의 뼈는 모두 몇 개쯤일까요? (숫자만)', answer: '206' }] },
    4: { hint: '선생님 책상 다리에 붙어 있어요', questions: [
      { type: 'choice', q: '운동할 때 물은 언제 마시면 가장 좋을까요?', choices: ['목이 마르기 전 틈틈이', '운동이 다 끝난 뒤 한꺼번에', '밥 먹기 직전에만', '잠자기 직전에만'], answer: '1' },
      { type: 'ox', q: '운동 중 목이 마르면 이미 몸에 물이 부족하다는 신호다.', answer: 'O' }] },
    5: { hint: '창가 화분 받침 밑을 들춰 봐요', questions: [
      { type: 'ox', q: '건강 체력에는 심폐 지구력, 근력, 유연성이 들어간다.', answer: 'O' }] },
    6: { hint: '', questions: [
      { type: 'choice', q: '농구에서 공을 들고 세 걸음 이상 걸으면 무엇일까요?', choices: ['더블 드리블', '트래블링', '파울', '점프볼'], answer: '2' }] }
  };
  const base = { treasureCount: 10, order: 'free', rotateStart: true, wrongWait: 10, points: 20, kok: 10, recharges: 2, minutes: 5, tagMode: 'solo', teamA: 'blue', teamB: 'orange' };
  return {
    rooms: {
      2417: { owner: T, title: '보물찾기 — 우리 몸과 건강', mode: 'treasure', status: 'lobby', createdAt: now - 3600e3,
        settings: Object.assign({}, base, { treasureCount: 6, order: 'seq', minutes: 10 }), treasures },
      7302: { owner: T, title: '콕 대결 — 파랑 대 주황 팀전', mode: 'tag', status: 'lobby', createdAt: now - 1800e3,
        settings: Object.assign({}, base, { tagMode: 'team', kok: 15, recharges: 1, minutes: 5 }) }
    },
    userRooms: { [T]: {
      2417: { title: '보물찾기 — 우리 몸과 건강', mode: 'treasure', createdAt: now - 3600e3 },
      7302: { title: '콕 대결 — 파랑 대 주황 팀전', mode: 'tag', createdAt: now - 1800e3 } } },
    sets: { [T]: { 'demo-set': { title: '우리 몸과 건강 6문제', treasures, savedAt: now - 86400e3 } } }
  };
}
