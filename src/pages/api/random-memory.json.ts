import type { APIRoute } from "astro";
import { articles } from "../../data/articles";
import { photoTopics } from "../../data/photos";
import { timeline } from "../../data/timeline";

export const GET: APIRoute = () => {
  const memoryGroups = [
    {
      type: "photo",
      items: photoTopics.flatMap((topic) =>
        topic.photos
          .filter((photo) => photo.image)
          .map((photo) => ({
            href: photo.image,
            title: photo.title,
            caption: [topic.title, photo.caption].filter(Boolean).join(" · ")
          }))
      )
    },
    {
      type: "article",
      items: articles.map((article) => ({
        href: article.path,
        title: article.title
      }))
    },
    {
      type: "timeline",
      items: timeline.map((moment, index) => ({
        href: `/timeline/#moment-${index + 1}`,
        title: `${moment.date} · ${moment.title}`
      }))
    }
  ];

  return new Response(JSON.stringify(memoryGroups), {
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    }
  });
};
