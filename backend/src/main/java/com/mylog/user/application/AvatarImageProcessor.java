package com.mylog.user.application;

import com.mylog.platform.image.ImageInspectionService;
import com.mylog.platform.web.InvalidRequestException;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;

/** Produces a small, metadata-free image suitable for the encrypted profile payload. */
@Component
public class AvatarImageProcessor {
    public static final int MAX_INPUT_BYTES = 5 * 1024 * 1024;
    public static final int MAX_OUTPUT_BYTES = 128 * 1024;
    private final ImageInspectionService inspection;

    public AvatarImageProcessor(ImageInspectionService inspection) { this.inspection = inspection; }

    public String process(byte[] bytes, String mime) {
        if (!"image/jpeg".equals(mime) && !"image/png".equals(mime))
            throw new InvalidRequestException("Ảnh đại diện chỉ hỗ trợ JPEG hoặc PNG.");
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_INPUT_BYTES)
            throw new InvalidRequestException("Chọn ảnh JPEG hoặc PNG không quá 5 MB.");
        // Reject WebP before the shared inspector's pass-through path.
        boolean jpeg = bytes.length >= 3 && (bytes[0] & 255) == 255 && (bytes[1] & 255) == 216 && (bytes[2] & 255) == 255;
        boolean png = bytes.length >= 8 && (bytes[0] & 255) == 137 && bytes[1] == 80 && bytes[2] == 78 && bytes[3] == 71;
        if (!(jpeg && "image/jpeg".equals(mime)) && !(png && "image/png".equals(mime)))
            throw new InvalidRequestException("Nội dung tệp không khớp định dạng JPEG/PNG.");
        try {
            var clean = inspection.inspectAndSanitize(bytes, mime);
            BufferedImage original = ImageIO.read(new ByteArrayInputStream(clean.bytes()));
            if (original == null) throw new InvalidRequestException("Không thể đọc ảnh đại diện.");
            int side = Math.min(original.getWidth(), original.getHeight());
            int x = (original.getWidth() - side) / 2;
            int y = (original.getHeight() - side) / 2;
            BufferedImage square = new BufferedImage(256, 256, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = square.createGraphics();
            try {
                g.setColor(Color.WHITE);
                g.fillRect(0, 0, 256, 256);
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                g.drawImage(original, 0, 0, 256, 256, x, y, x + side, y + side, null);
            } finally { g.dispose(); }
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            if (!ImageIO.write(square, "jpeg", output) || output.size() > MAX_OUTPUT_BYTES)
                throw new InvalidRequestException("Không thể thu nhỏ ảnh đại diện. Hãy chọn ảnh khác.");
            return "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(output.toByteArray());
        } catch (IOException | IndexOutOfBoundsException exception) {
            throw new InvalidRequestException("Ảnh đại diện bị lỗi hoặc không thể đọc.");
        }
    }
}
