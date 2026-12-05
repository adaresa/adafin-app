import { ScrollViewStyleReset } from "expo-router/html";
import { type PropsWithChildren } from "react";

/** Web only: the root HTML for static rendering, run in Node without the DOM. */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang='en'>
      <head>
        <meta charSet='utf-8' />
        <meta httpEquiv='X-UA-Compatible' content='IE=edge' />
        <meta
          name='viewport'
          content='width=device-width, initial-scale=1, shrink-to-fit=no'
        />

        <ScrollViewStyleReset />

        {/* Raw CSS so the background never flickers in dark mode. */}
        <style />
      </head>
      <body>{children}</body>
    </html>
  );
}
