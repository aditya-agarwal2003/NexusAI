import mongoose from "mongoose";

/**
 * Lightweight in-memory store for Mongoose models when mongod binary is unavailable.
 * Supports find, findOne, findById, create, insertMany, updateOne, findOneAndUpdate,
 * findByIdAndUpdate, findOneAndDelete, deleteOne, deleteMany, countDocuments,
 * and chained .select(), .sort(), .skip(), .limit().
 */
function getByPath(obj, path) {
  return path.split(".").reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
}

function setByPath(obj, path, val) {
  const parts = path.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== "object") {
      cur[parts[i]] = {};
    }
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = val;
}

function clone(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return new Date(val.getTime());
  if (val instanceof mongoose.Types.ObjectId) return new mongoose.Types.ObjectId(val.toString());
  if (Array.isArray(val)) return val.map(clone);
  if (typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = clone(v);
    }
    return out;
  }
  return val;
}

function normalizeId(v) {
  if (v instanceof mongoose.Types.ObjectId) return v.toString();
  return v;
}

function matchesFilter(doc, filter = {}) {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === "$expr" && cond?.$lt) {
      const [leftPath, rightPath] = cond.$lt;
      const leftVal = getByPath(doc, leftPath.replace(/^\$/, ""));
      const rightVal = getByPath(doc, rightPath.replace(/^\$/, ""));
      if (!(leftVal < rightVal)) return false;
      continue;
    }
    if (key === "$expr" && cond?.$lte) {
      const [leftExpr, rightPath] = cond.$lte;
      const leftVal =
        leftExpr && typeof leftExpr === "object" && leftExpr.$add
          ? leftExpr.$add.reduce((sum, item) => {
              if (typeof item === "number") return sum + item;
              return sum + Number(getByPath(doc, String(item).replace(/^\$/, "")) || 0);
            }, 0)
          : getByPath(doc, String(leftExpr).replace(/^\$/, ""));
      const rightVal = getByPath(doc, String(rightPath).replace(/^\$/, ""));
      if (!(leftVal <= rightVal)) return false;
      continue;
    }

    const docVal = getByPath(doc, key);
    if (cond && typeof cond === "object" && !(cond instanceof Date) && !(cond instanceof mongoose.Types.ObjectId) && !(cond instanceof RegExp)) {
      if ("$exists" in cond) {
        if ((docVal !== undefined) !== Boolean(cond.$exists)) {
          return false;
        }
      }
      if ("$gt" in cond) {
        if (!(docVal > cond.$gt)) return false;
      }
      if ("$lt" in cond) {
        if (!(docVal < cond.$lt)) return false;
      }
      if ("$lte" in cond) {
        if (!(new Date(docVal) <= new Date(cond.$lte))) return false;
      }
      if ("$gte" in cond) {
        if (!(new Date(docVal) >= new Date(cond.$gte))) return false;
      }
      if ("$ne" in cond) {
        if (normalizeId(docVal) === normalizeId(cond.$ne)) return false;
      }
      if ("$regex" in cond) {
        const re = new RegExp(cond.$regex, cond.$options || "");
        if (!re.test(String(docVal || ""))) return false;
      }
    } else {
      if (normalizeId(docVal) !== normalizeId(cond)) return false;
    }
  }
  return true;
}

function applyUpdate(doc, update = {}) {
  if (update.$set) {
    for (const [k, v] of Object.entries(update.$set)) {
      setByPath(doc, k, clone(v));
    }
  }
  if (update.$push) {
    for (const [key, value] of Object.entries(update.$push)) {
      setByPath(doc, key, [...(getByPath(doc, key) || []), clone(value)]);
    }
  }
  if (update.$inc) {
    for (const [k, v] of Object.entries(update.$inc)) {
      const cur = Number(getByPath(doc, k) || 0);
      setByPath(doc, k, cur + Number(v));
    }
  }
  doc.updatedAt = new Date();
}

function makeDocInstance(store, Model, rawData) {
  const data = clone(rawData);
  const instance = new Model(data);
  // Restore exact _id, timestamps, etc.
  Object.assign(instance, data);
  instance.save = async () => {
    const idx = store.findIndex((d) => String(d._id) === String(instance._id));
    const plain = instance.toObject ? instance.toObject() : { ...instance };
    plain.updatedAt = new Date();
    if (idx >= 0) store[idx] = plain;
    else store.push(plain);
    return instance;
  };
  return instance;
}

function makeQuery(store, Model, initialResults, isSingle = false) {
  let results = initialResults;
  let selectFields = null;
  let lean = false;

  const query = {
    select(fields) {
      selectFields = fields;
      return query;
    },
    lean() {
      lean = true;
      return query;
    },
    async *cursor() {
      for (const result of results) yield clone(result);
    },
    sort(sortObj) {
      const [[field, dir]] = Object.entries(sortObj);
      results = [...results].sort((a, b) => {
        const av = getByPath(a, field);
        const bv = getByPath(b, field);
        if (av < bv) return dir === -1 ? 1 : -1;
        if (av > bv) return dir === -1 ? -1 : 1;
        return 0;
      });
      return query;
    },
    skip(n) {
      results = results.slice(n);
      return query;
    },
    limit(n) {
      results = results.slice(0, n);
      return query;
    },
    then(resolve, reject) {
      try {
        const applySelect = (doc) => {
          if (!doc) return null;
          const inst = lean ? clone(doc) : makeDocInstance(store, Model, doc);
          if (selectFields && selectFields.includes("-password")) {
            inst.password = undefined;
          }
          return inst;
        };
        if (isSingle) {
          resolve(applySelect(results[0] || null));
        } else {
          resolve(results.map(applySelect));
        }
      } catch (err) {
        reject(err);
      }
    },
    catch(onRejected) {
      return Promise.resolve().then(() => query).catch(onRejected);
    },
  };
  return query;
}

export function attachInMemoryModel(Model) {
  const store = [];

  Model.create = async (docOrArr) => {
    const createOne = (input) => {
      const m = new Model(input);
      const plain = m.toObject();
      plain._id = plain._id || new mongoose.Types.ObjectId();
      const now = new Date();
      plain.createdAt = plain.createdAt || now;
      plain.updatedAt = plain.updatedAt || now;
      store.push(plain);
      return makeDocInstance(store, Model, plain);
    };
    if (Array.isArray(docOrArr)) return docOrArr.map(createOne);
    return createOne(docOrArr);
  };

  Model.insertMany = async (arr) => Model.create(arr);

  Model.find = (filter = {}) => {
    const matched = store.filter((d) => matchesFilter(d, filter));
    return makeQuery(store, Model, matched, false);
  };

  Model.findOne = (filter = {}) => {
    const matched = store.filter((d) => matchesFilter(d, filter));
    return makeQuery(store, Model, matched.slice(0, 1), true);
  };

  Model.findById = (id) => {
    const matched = store.filter((d) => String(d._id) === String(id));
    return makeQuery(store, Model, matched.slice(0, 1), true);
  };

  Model.findOneAndUpdate = (filter = {}, update = {}, options = {}) => {
    const idx = store.findIndex((d) => matchesFilter(d, filter));
    if (idx === -1) return makeQuery(store, Model, [], true);
    const before = clone(store[idx]);
    applyUpdate(store[idx], update);
    const chosen = options.returnDocument === "after" || options.new ? store[idx] : before;
    return makeQuery(store, Model, [chosen], true);
  };

  Model.findByIdAndUpdate = (id, update = {}, options = {}) => {
    return Model.findOneAndUpdate({ _id: id }, update, options);
  };

  Model.findOneAndDelete = async (filter = {}) => {
    const idx = store.findIndex((d) => matchesFilter(d, filter));
    if (idx === -1) return null;
    const [removed] = store.splice(idx, 1);
    return makeDocInstance(store, Model, removed);
  };

  Model.updateOne = async (filter = {}, update = {}, options = {}) => {
    const idx = store.findIndex((d) => matchesFilter(d, filter));
    if (idx === -1 && options.upsert) {
      const inserted = await Model.create({ ...filter, ...update.$setOnInsert });
      return { matchedCount: 0, modifiedCount: 0, upsertedId: inserted._id };
    }
    if (idx === -1) return { matchedCount: 0, modifiedCount: 0 };
    applyUpdate(store[idx], update);
    return { matchedCount: 1, modifiedCount: 1 };
  };

  Model.deleteOne = async (filter = {}) => {
    const idx = store.findIndex((d) => matchesFilter(d, filter));
    if (idx === -1) return { deletedCount: 0 };
    store.splice(idx, 1);
    return { deletedCount: 1 };
  };

  Model.deleteMany = async (filter = {}) => {
    let deleted = 0;
    for (let i = store.length - 1; i >= 0; i--) {
      if (matchesFilter(store[i], filter)) {
        store.splice(i, 1);
        deleted++;
      }
    }
    return { deletedCount: deleted };
  };

  Model.countDocuments = async (filter = {}) => {
    return store.filter((d) => matchesFilter(d, filter)).length;
  };

  return () => {
    store.length = 0;
  };
}
