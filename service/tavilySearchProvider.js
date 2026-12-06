export const tavilySearchProvider = async ({
  query,
  maxResults = 5,
  signal,
}) => {
  const apiKey = process.env.TAVILY_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("Search provider not configured");
  }

  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      search_depth: "basic",
      topic: "general",
      auto_parameters: false,
      max_results: Math.min(maxResults, 5),
      include_answer: false,
      include_raw_content: false,
      include_images: false,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Search provider error: ${response.status}`);
  }

  const data = await response.json();

  return Array.isArray(data.results)
    ? data.results.map((result) => ({
        title: result.title,
        url: result.url,
        content: result.content,
      }))
    : [];
};
