/**
 * 곧은 큰따옴표 짝을 굽은 큰따옴표(“ ”)로 바꿉니다. 짝이 없는 따옴표는 그대로 둡니다.
 * 본문 문장은 마크다운 처리기(smartypants)가 바꿔 주지만, 부품 속성으로 넘긴 그림 설명은 그대로 오므로 본문과 모양을 맞출 때 씁니다.
 */
const toCurlyQuotes = (text: string) => text.replace(/"([^"]*)"/g, "“$1”");

export default toCurlyQuotes;
