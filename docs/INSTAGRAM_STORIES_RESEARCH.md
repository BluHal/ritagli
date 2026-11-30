# Instagram Stories export research

Sources checked on 28 November 2026. Playback in the Instagram app remains to be verified on a device.

## Organic Stories in the Instagram app

- **Format.** Instagram Stories are a vertical, full-screen viewing format. A creator can share an individual photo or video from the phone. Meta recommends a 9:16 canvas at **1080 × 1920** and advises placing important content away from Instagram’s interface overlays. [Meta Blueprint, Instagram Stories course](https://en-gb.facebook.com/business/learn/lessons/instagram-stories)
- **Viewer navigation.** Instagram’s launch announcement described tapping to advance or go back within an account’s Stories and swiping to jump to another account. Current Meta developer documentation still distinguishes `TAP_FORWARD` (Forward) from `SWIPE_FORWARD` (Next Story). The published media determines what appears in each item. Instagram handles the gesture and the transition to the next item. [Instagram launch announcement reproduced by Instagram executive Morin Oluwole](https://www.linkedin.com/pulse/introducing-instagram-stories-morin-oluwole) · [Meta Media Insights, `story_navigation_action_type`](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights)
- **Video duration for manual upload.** Meta’s organic Stories course gives **90 seconds** in its overview and **60 seconds** in its FAQ. A universal maximum for a manually uploaded video remains unverified. The publishing API and the native composer handoff have their own documented limits below. [Meta Blueprint, Instagram Stories course](https://en-gb.facebook.com/business/learn/lessons/instagram-stories)

## Supported publishing and sharing routes

| Route | What Meta documents |
| --- | --- |
| Manual upload from the phone | The creator can select an existing photo or video from the phone and publish it through Instagram’s Story composer. [Meta Blueprint, Instagram Stories course](https://en-gb.facebook.com/business/learn/lessons/instagram-stories) |
| Content Publishing API | A Story is created as an image or video container with `media_type=STORIES` and then published. The Facebook Login route reserves Story publishing for business accounts. Story images are sRGB JPEG up to 8 MB with 9:16 recommended. Story videos are 3–60 seconds and up to 100 MB, with MP4 or MOV, H.264 or HEVC, 23–60 fps, and 9:16 recommended. [Meta IG User Media reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media) · [Meta Content Publishing guide](https://developers.facebook.com/documentation/instagram-platform/content-publishing) · [Meta Instagram API with Facebook Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/) |
| Native mobile handoff | Third-party iOS and Android apps can open Instagram’s composer with a photo or video background and an optional image sticker. Meta documents a **20-second** video limit for this handoff. The user publishes from the composer. [Meta Sharing to Stories](https://developers.facebook.com/documentation/instagram-platform/sharing-to-stories) |

The documented publishing and handoff parameters provide control over the submitted media. They expose no setting for a custom next-item transition, a timeline marker that a tap can seek to inside one video, or the display duration of a photo Story. A pan rendered into a single video gives the export control over the motion and timing within that file. Across separate Story items, the export can align adjacent compositions and matching frames. Continuous playback across those items still depends on how Instagram advances and plays them. [Meta IG User Media reference, Story containers and parameters](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media) · [Meta Sharing to Stories](https://developers.facebook.com/documentation/instagram-platform/sharing-to-stories) · [Meta Media Insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights)

## Paid Stories placements

Meta’s Ads Guide says video ads under 16 seconds play in full and that longer ads may be divided into cards. It also describes an optional *Keep Watching* prompt for eligible ads, and lists a 1440 × 2560 recommendation. These figures and behaviors are specific to paid placement. [Meta Ads Guide, Instagram Stories video](https://business-auth.facebook.com/business/ads-guide/update/video/instagram-story/outcome-leads/on-ad)

## Fit with Ritagli

The editor already treats a **Composition** as one horizontal arrangement. The [Product Brief](PRODUCT_BRIEF.md#preview-and-export) specifies a 9:16 preset and 1080 × 1920 px per slide. The [current export](../src/main.ts#L2475-L2515) writes ordered files, using JPEG for still slides and MP4 for slides with playable video. A cross-boundary photo shares the same geometry on both sides of the cut. The [existing MP4 renderer](../src/motion-export.ts#L7-L47) records a fixed slide viewport. A pan needs a moving viewport that can show portions of two slides in the same frame.

| Export approach | What the viewer sees | Trade-off |
| --- | --- | --- |
| Ordered files per slide | Each Story shows the next slice of the same composition. | Reuses the present workflow. Instagram controls the cut and there are no intermediate views of the composition. |
| Separate Stories with an opening pan | Story 1 shows slide 1. Story 2 opens on the final view of Story 1, pans to slide 2, and holds. Subsequent Stories repeat that pattern. | Preserves a native tap target for each slide. The match depends on each preceding pan having finished and on the player starting the next clip cleanly. |
| One vertical video | A single 9:16 viewport pans along the whole composition, with optional holds on individual slides. | Keeps the entire movement inside one video. The viewer gets one Story segment and cannot use native Story taps as chapter controls. |

If advancing one slide per tap is the priority, try separate clips with an opening pan on a three-slide synthetic composition. Upload the clips manually and check natural advance, early taps, backward taps, and clip-boundary delays on Instagram for iOS and Android. Also check whether Instagram's interface covers text near the top and bottom. The project can control the rendered frames and validate their alignment. The Instagram viewer controls loading, playback, and navigation between files.
