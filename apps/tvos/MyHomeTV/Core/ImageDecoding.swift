import ImageIO
import UIKit

/// Decodifica ridimensionata: la TV non ha bisogno di bitmap a piena risoluzione
/// (copertine e fotogrammi camera arrivano anche a 4000 px) e la memoria è poca.
enum ImageDecoding {
    /// Lato massimo in pixel dopo la decodifica.
    static let maxPixelSize = 1200

    static func downscaled(_ data: Data, maxPixelSize: Int = ImageDecoding.maxPixelSize) -> UIImage? {
        let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(data as CFData, sourceOptions) else { return nil }
        let options = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
        ] as CFDictionary
        guard let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options) else { return nil }
        return UIImage(cgImage: cg)
    }
}
