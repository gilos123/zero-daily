-- A comic can have realistic pictures from docs/img/comics. The scene is shown until there is one.
comment on column public.contents.body is
  'podcast: {"lines": [text]}. story: {"paragraphs": [text]}. comic: {"panels": [{"caption", "speech", "alt", "scene", "image"}], "picture_prompt"}. image is a file name in docs/img/comics.';
