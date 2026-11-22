const day: Intl.DateTimeFormatOptions = {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
};
const minute: Intl.DateTimeFormatOptions = {
  ...day,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
};

// The Swedish locale uses the product's numeric YYYY-MM-DD and 24-hour clock.
export const fullDay = new Intl.DateTimeFormat('sv-SE', day);
export const fullMinute = new Intl.DateTimeFormat('sv-SE', minute);
export const fullSecond = new Intl.DateTimeFormat('sv-SE', { ...minute, second: '2-digit' });
