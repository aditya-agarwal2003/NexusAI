import { getAvailableModels } from "../service/modelService.js";

export const listModels = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";
    const result = await getAvailableModels({ forceRefresh });

    return res.status(200).json({
      models: result.models,
      source: result.source,
      isMockMode: result.isMockMode,
    });
  } catch (err) {
    return next(err);
  }
};
