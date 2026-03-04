/**
 * Timezone-aware date/time formatters.
 * Always formats to IST (Asia/Kolkata) regardless of server timezone.
 */

const formatDateIST = (date) => {
    if (!(date instanceof Date) || isNaN(date)) return 'Invalid Date';
    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
    }).format(date);
};

const formatTimeIST = (date) => {
    if (!(date instanceof Date) || isNaN(date)) return 'Invalid Time';
    return new Intl.DateTimeFormat('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
    }).format(date);
};

const formatDateTimeIST = (date) => {
    if (!(date instanceof Date) || isNaN(date)) return 'Invalid DateTime';
    return `${formatDateIST(date)} ${formatTimeIST(date)}`;
};

module.exports = { formatDateIST, formatTimeIST, formatDateTimeIST };
