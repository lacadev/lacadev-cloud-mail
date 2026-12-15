import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/vi'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import i18n from "@/i18n/index.js";
dayjs.extend(utc)
dayjs.extend(timezone)
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

// Words and format patterns live in the i18n files, so a new language needs no code here.
const t = (key, values) => i18n.global.t(key, values)
const local = (d) => d.locale(t('dayjsLocale'))

export function fromNow(date) {
    const d = local(dayjs.utc(date).tz(timeZone));
    const now = dayjs();
    const diffSeconds = now.diff(d, 'second');
    const diffMinutes = now.diff(d, 'minute');
    const diffHours = now.diff(d, 'hour');

    if (now.isSame(d, 'day')) {
        if (diffSeconds < 60) return t('justNow');
        if (diffMinutes < 60) return t('minutesAgo', {n: diffMinutes});
        if (diffHours < 2) return t('hourAgo');
        return d.format(t('fmtTime'));
    }

    if (now.subtract(1, 'day').isSame(d, 'day')) {
        return t('yesterdayAt', {time: d.format(t('fmtTime'))});
    }

    return d.year() === now.year()
        ? d.format(t('fmtDate'))
        : d.format(t('fmtDateNum'));
}

export function formatDetailDate(time) {
    const d = local(dayjs.utc(time).tz(timeZone));
    return d.year() === dayjs().year()
        ? d.format(t('fmtDetail'))
        : d.format(t('fmtDetailYear'));
}

export function tzDayjs(time) {
    return local(dayjs.utc(time).tz(timeZone))
}

export function toUtc(time) {
    return dayjs(time).utc()
}

export function setExtend(lang) {
    dayjs.locale(lang)
}
