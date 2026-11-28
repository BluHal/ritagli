#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>

CFDataRef contact_sheet_image_thumbnail(const char *path, uint32_t size) CF_RETURNS_RETAINED {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithFileSystemRepresentation:path
                                                   isDirectory:NO
                                                  relativeToURL:nil];
        if (!url) return NULL;

        NSDictionary *sourceOptions = @{(__bridge NSString *)kCGImageSourceShouldCache: @NO};
        CGImageSourceRef source = CGImageSourceCreateWithURL(
            (__bridge CFURLRef)url, (__bridge CFDictionaryRef)sourceOptions);
        if (!source) return NULL;

        CGImageRef thumbnail = NULL;
        CFStringRef type = CGImageSourceGetType(source);
        if (type && (CFEqual(type, CFSTR("public.jpeg")) || CFEqual(type, CFSTR("public.png")))) {
            NSDictionary *options = @{
                (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
                (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform: @YES,
                (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize: @(size),
                (__bridge NSString *)kCGImageSourceShouldCacheImmediately: @YES,
            };
            thumbnail = CGImageSourceCreateThumbnailAtIndex(
                source, 0, (__bridge CFDictionaryRef)options);
        }
        BOOL complete = thumbnail &&
            CGImageSourceGetStatusAtIndex(source, 0) == kCGImageStatusComplete;
        CFRelease(source);
        if (!thumbnail) return NULL;
        if (!complete) {
            CGImageRelease(thumbnail);
            return NULL;
        }

        CGImageAlphaInfo alpha = CGImageGetAlphaInfo(thumbnail);
        BOOL hasAlpha = alpha != kCGImageAlphaNone &&
            alpha != kCGImageAlphaNoneSkipFirst && alpha != kCGImageAlphaNoneSkipLast;
        NSMutableData *data = [NSMutableData data];
        CGImageDestinationRef destination = CGImageDestinationCreateWithData(
            (__bridge CFMutableDataRef)data, hasAlpha ? CFSTR("public.png") : CFSTR("public.jpeg"), 1, NULL);
        BOOL encoded = NO;
        if (destination) {
            NSDictionary *options = @{
                (__bridge NSString *)kCGImageDestinationLossyCompressionQuality: @0.87,
            };
            CGImageDestinationAddImage(destination, thumbnail, hasAlpha ? NULL : (__bridge CFDictionaryRef)options);
            encoded = CGImageDestinationFinalize(destination);
            CFRelease(destination);
        }
        CGImageRelease(thumbnail);
        return encoded ? (__bridge_retained CFDataRef)data : NULL;
    }
}
