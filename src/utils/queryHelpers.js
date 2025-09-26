exports.paginate = (query, page = 1, limit = 10) => {
    const skip = (page - 1) * limit;
    return query.skip(skip).limit(parseInt(limit));
};

exports.applyFilters = (query, filters) => {
    // This is a basic example. More complex filtering logic can be added here.
    // For example, handling date ranges, regex searches, etc.
    for (const key in filters) {
        if (filters[key] !== undefined) {
            query = query.where(key).equals(filters[key]);
        }
    }
    return query;
};

exports.applyPopulations = (query, populations) => {
    if (Array.isArray(populations)) {
        populations.forEach(p => {
            query = query.populate(p);
        });
    }
    return query;
};

exports.applySort = (query, sortBy = 'createdAt', sortOrder = 'desc') => {
    const sort = { [sortBy]: sortOrder === 'desc' ? -1 : 1 };
    return query.sort(sort);
};
