package com.mylog.user;

import com.mylog.platform.image.ImageInspectionService;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.user.application.AvatarImageProcessor;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.assertj.core.api.Assertions.*;

class AvatarImageProcessorTest {
    private final AvatarImageProcessor images = new AvatarImageProcessor(new ImageInspectionService());

    static byte[] syntheticPng() throws Exception {
        BufferedImage image = new BufferedImage(600, 200, BufferedImage.TYPE_INT_ARGB);
        var g = image.createGraphics();
        g.setColor(Color.RED); g.fillRect(0, 0, 200, 200);
        g.setColor(Color.GREEN); g.fillRect(200, 0, 200, 200);
        g.setColor(Color.BLUE); g.fillRect(400, 0, 200, 200);
        g.dispose();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "png", bytes);
        return bytes.toByteArray();
    }

    @Test void cropsTheCenterAndBoundsTheEncodedImage() throws Exception {
        String url = images.process(syntheticPng(), "image/png");
        byte[] bytes = Base64.getDecoder().decode(url.substring("data:image/jpeg;base64,".length()));
        assertThat(bytes.length).isLessThanOrEqualTo(AvatarImageProcessor.MAX_OUTPUT_BYTES);
        BufferedImage result = ImageIO.read(new ByteArrayInputStream(bytes));
        assertThat(result.getWidth()).isEqualTo(256);
        assertThat(result.getHeight()).isEqualTo(256);
        Color center = new Color(result.getRGB(128, 128));
        assertThat(center.getGreen()).isGreaterThan(240);
        assertThat(center.getRed()).isLessThan(15);
    }

    @Test void supportsJpegAndFlattensTransparencyToWhite() throws Exception {
        var transparent = new BufferedImage(40, 40, BufferedImage.TYPE_INT_ARGB);
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(transparent, "png", bytes);
        String first = images.process(bytes.toByteArray(), "image/png");
        byte[] jpeg = Base64.getDecoder().decode(first.substring(first.indexOf(',') + 1));
        var result = ImageIO.read(new ByteArrayInputStream(jpeg));
        assertThat(new Color(result.getRGB(10, 10))).isEqualTo(Color.WHITE);
        assertThat(images.process(jpeg, "image/jpeg")).startsWith("data:image/jpeg;base64,");
    }

    @Test void rejectsOversizedEmptySvgFakeAndMismatchedImages() throws Exception {
        assertThatThrownBy(() -> images.process(new byte[0], "image/png")).isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> images.process(new byte[AvatarImageProcessor.MAX_INPUT_BYTES + 1], "image/png"))
                .isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> images.process("<svg/>".getBytes(StandardCharsets.UTF_8), "image/svg+xml"))
                .isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> images.process(syntheticPng(), "image/jpeg")).isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> images.process(new byte[] {(byte) 255, (byte) 216, (byte) 255}, "image/jpeg"))
                .isInstanceOf(InvalidRequestException.class);
    }
}
