# Uploads the store listing of every language in fastlane/metadata/android (title, short and full description, icon, feature
# graphic, phone screenshots) to Google Play in one edit. fastlane's own `supply` wants a release to exist first, which a new app
# does not have, so this uses its Play client directly.
#   ruby scripts/play-listing.rb            validates the edit with Google and throws it away
#   ruby scripts/play-listing.rb commit     saves it
#   ... title-only                           only the titles: the descriptions and images on Google Play stay as they are
require 'fastlane'
require 'supply'

commit = ARGV.include?('commit')
title_only = ARGV.include?('title-only')
root = File.expand_path('../fastlane/metadata/android', __dir__)
Supply.config = FastlaneCore::Configuration.create(Supply::Options.available_options, {
  package_name: 'cz.kaln.moop',
  json_key: ENV['PLAY_SERVICE_ACCOUNT_JSON'] || File.expand_path('~/.config/moop/play-service-account.json'),
})
client = Supply::Client.make_from_config
client.begin_edit(package_name: 'cz.kaln.moop')
begin
  Dir.children(root).sort.each do |lang|
    dir = File.join(root, lang)
    read = ->(name) { f = File.join(dir, name); File.exist?(f) ? File.read(f).strip : nil }
    title = read.('title.txt')
    next unless title
    if title_only
      live = client.listing_for_language(lang)
      if live.nil? || live.full_description.to_s.empty?
        puts "#{lang}: not on Google Play yet, left out"
        next
      end
      puts "#{lang}: title #{live.title} -> #{title}"
      client.update_listing_for_language(language: lang, title: title, short_description: live.short_description, full_description: live.full_description, video: live.video)
      next
    end
    puts "#{lang}: texts"
    client.update_listing_for_language(language: lang, title: title, short_description: read.('short_description.txt'), full_description: read.('full_description.txt'), video: nil)
    images = File.join(dir, 'images')
    next unless File.directory?(images)
    %w[icon featureGraphic].each do |type|
      path = Dir.glob(File.join(images, "#{type}.png")).first
      next unless path
      puts "#{lang}: #{type}"
      client.upload_image(image_path: path, image_type: type, language: lang)
    end
    shots = Dir.glob(File.join(images, 'phoneScreenshots', '*.png')).sort
    unless shots.empty?
      client.clear_screenshots(image_type: 'phoneScreenshots', language: lang)
      shots.each do |path|
        puts "#{lang}: screenshot #{File.basename(path)}"
        client.upload_image(image_path: path, image_type: 'phoneScreenshots', language: lang)
      end
    end
  end
  if commit
    client.commit_current_edit!
    puts 'saved'
  else
    client.validate_current_edit!
    client.abort_current_edit
    puts 'valid (nothing saved)'
  end
rescue StandardError => e
  client.abort_current_edit rescue nil
  abort "failed: #{e.message}"
end
